import { MONS_MOVES_PER_TURN } from "../engine/board/config.js";
import { BOARD_CELLS } from "../engine/board/geometry.js";
import { COLOR_COUNT, at, i32 } from "./board.js";
import { WIN_VALUE, evaluateWithTables } from "./evaluation.js";
import {
  DEFAULT_EVAL_TABLES,
  DEFAULT_WEIGHTS,
  NORMAL_WEIGHTS,
  memoizedEvalTables,
  memoizedNormalizedEvalWeights,
  type EvalTables,
  type EvalWeights,
} from "./evaluation-weights.js";
import { MAX_MOVES, TACTICAL_THRESHOLD, generateFinishes, generateMoves } from "./moves.js";
import {
  FastPosition,
  FAST_MOVE_UNREPRESENTABLE,
  MOVE_MON,
  applyFastMove,
  moveFrom,
  moveTo,
  moveType,
  positionWinner,
  sameSquares,
} from "./state.js";
import {
  DEFAULT_TUNING,
  MAX_NONTERMINAL_SCORE,
  MAX_PLY,
  memoizedSearchLimits,
  type NormalizedSearchTuning,
  type SearchLimits,
} from "./search-tuning.js";
import { MoveCache } from "./move-cache.js";
import { orderMoves, selectBest } from "./ordering.js";
import {
  TranspositionTable,
  boundDepth,
  boundScore,
  canReuseBound,
  isFutilityBound,
  scalarIndex,
  stateKeyLo,
  stateKeyHi,
  transpositionBound,
} from "./transposition.js";

const EVAL_CACHE_BITS = 16;
const EVAL_CACHE_ENTRIES = 1 << EVAL_CACHE_BITS;
const EVAL_CACHE_MASK = EVAL_CACHE_ENTRIES - 1;
const EVAL_CACHE_EPOCH_LIMIT = 1 << 30;
const TIMEOUT_CHECK_MASK = 2_047;
const FINISH_NODE_LIMIT = 512;
const INFINITY_SCORE = WIN_VALUE * 2;
const NO_TIMEOUT = (): boolean => false;
type SearchOutcome = {
  readonly move: number;
  readonly score: number;
  readonly depth: number;
  readonly nodes: number;
  readonly supported: boolean;
};

type RootSearchOutcome = {
  readonly move: number;
  readonly score: number;
  readonly selective: boolean;
  readonly verifiedChallenger?: boolean;
  readonly provenWin?: boolean;
};

export class FastSearcher {
  readonly #positions: FastPosition[] = [];
  readonly #moves: Int32Array[] = [];
  readonly #orderKeys: Int32Array[] = [];
  readonly #table = new TranspositionTable();
  readonly #moveCache = new MoveCache();
  readonly #killers = new Int32Array(MAX_PLY * 2);
  readonly #history = new Int32Array(COLOR_COUNT * BOARD_CELLS * BOARD_CELLS);
  readonly #moveAtPly = new Int32Array(MAX_PLY + 1);
  readonly #evalCache = new Int32Array(EVAL_CACHE_ENTRIES * 4);
  #evalEpoch = 0;
  #evalCacheWeights: EvalWeights | undefined;
  #evalCacheThreat = 0;
  #evalCacheSquares: ArrayLike<number> | undefined;
  #tables: EvalTables = DEFAULT_EVAL_TABLES;
  #cacheFutilityUpper = false;
  #tuning: NormalizedSearchTuning = DEFAULT_TUNING;
  #windowThreat = 0;
  #nodes = 0;
  #nodeLimit = 0;
  #stopped = false;
  #unsupported = false;
  #selectiveEpoch = 0;
  #turnEpoch = 0;
  #checkTimeout: () => boolean = NO_TIMEOUT;

  public constructor() {
    for (let ply = 0; ply <= MAX_PLY; ply += 1) {
      this.#positions.push(new FastPosition());
      this.#moves.push(new Int32Array(MAX_MOVES));
      this.#orderKeys.push(new Int32Array(MAX_MOVES));
    }
  }

  public get root(): FastPosition {
    return at(this.#positions, 0);
  }

  public search(
    limits: SearchLimits,
    checkTimeout: () => boolean,
    weights: EvalWeights = DEFAULT_WEIGHTS,
  ): SearchOutcome {
    const { maxDepth, maxNodes, tuning } = memoizedSearchLimits(limits);
    const normalizedWeights = memoizedNormalizedEvalWeights(weights);
    this.#unsupported = false;
    this.#cacheFutilityUpper = false;
    this.#selectiveEpoch = 0;
    this.#turnEpoch = 0;
    if (positionWinner(this.root) !== -1) {
      return {
        move: 0,
        score: 0,
        depth: 0,
        nodes: 0,
        supported: true,
      };
    }

    this.#tables = memoizedEvalTables(normalizedWeights);
    this.#cacheFutilityUpper = normalizedWeights === NORMAL_WEIGHTS;
    this.#tuning = tuning;
    this.#windowThreat = tuning.winsNextTurnThreat;
    // Cached evaluations stay valid across searches: the cache key covers the whole
    // position, so entries only go stale when the weights, the tuning's evaluation
    // term, or the variant's static square layout change.
    const squaresChanged = !sameSquares(this.#evalCacheSquares, this.root.squares);
    if (
      normalizedWeights !== this.#evalCacheWeights ||
      tuning.winsNextTurnThreat !== this.#evalCacheThreat ||
      squaresChanged
    ) {
      this.#evalCacheWeights = normalizedWeights;
      this.#evalCacheThreat = tuning.winsNextTurnThreat;
      this.#evalCacheSquares = this.root.squares;
      if (this.#evalEpoch >= EVAL_CACHE_EPOCH_LIMIT) {
        this.#evalEpoch = 0;
        this.#evalCache.fill(0);
      }
      this.#evalEpoch += 1;
    }
    this.#nodes = 0;
    this.#nodeLimit = maxNodes;
    this.#stopped = false;
    this.#checkTimeout = checkTimeout;
    this.#moveCache.beginSearch();
    try {
      this.#killers.fill(0);
      this.#history.fill(0);

      let bestMove = 0;
      let bestScore = 0;
      let completedDepth = 0;
      for (let depth = 1; depth <= maxDepth; depth += 1) {
        if (depth === 2) {
          if (this.#nodes >= this.#nodeLimit || !this.#table.prepare(this.#checkTimeout, maxNodes)) {
            this.#stopped = true;
            break;
          }
        }
        if (depth === 3) {
          // Each pass needs at least the same allowance when its continuation becomes the next root.
          let setupBudget = FINISH_NODE_LIMIT;
          let length = 0;
          for (let end = this.root.monsMoves; end <= MONS_MOVES_PER_TURN; end += 1) {
            const budget = end === MONS_MOVES_PER_TURN ? 128 : 16;
            setupBudget -= budget;
            length = this.#findFinish(0, maxDepth, this.#nodes + budget, end);
            if (length !== 0 || this.#isStopped()) break;
          }
          if (length === 0 && !this.#isStopped()) {
            length = this.#findFinish(0, maxDepth, this.#nodes + setupBudget);
          }
          if (length !== 0) {
            bestMove = i32(this.#moveAtPly, 0);
            bestScore = WIN_VALUE - length + 1;
            completedDepth = length;
            break;
          }
          if (this.#isStopped()) break;
        }
        let alphaStart = -INFINITY_SCORE;
        let betaStart = INFINITY_SCORE;
        if (tuning.aspirationDelta > 0 && completedDepth > 0 && depth >= tuning.aspirationMinDepth) {
          alphaStart = bestScore - tuning.aspirationDelta;
          betaStart = bestScore + tuning.aspirationDelta;
        }
        let outcome = this.#searchRoot(depth, bestMove, alphaStart, betaStart, bestMove);
        let widenings = 0;
        while (
          !this.#isStopped() &&
          outcome.provenWin !== true &&
          outcome.move !== 0 &&
          (outcome.score <= alphaStart || outcome.score >= betaStart) &&
          (alphaStart > -INFINITY_SCORE || betaStart < INFINITY_SCORE)
        ) {
          widenings += 1;
          const widened = tuning.aspirationDelta * (1 << widenings);
          if (outcome.score <= alphaStart) {
            alphaStart = widenings >= 2 ? -INFINITY_SCORE : outcome.score - widened;
          }
          if (outcome.score >= betaStart) {
            betaStart = widenings >= 2 ? INFINITY_SCORE : outcome.score + widened;
          }
          outcome = this.#searchRoot(depth, outcome.move, alphaStart, betaStart, bestMove);
        }
        if (outcome.move === 0) break;
        if (this.#isStopped()) {
          if (
            completedDepth === 0 ||
            (this.#tables.learnedPro !== undefined &&
              outcome.verifiedChallenger === true &&
              // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
              !this.#unsupported)
          ) {
            bestMove = outcome.move;
            bestScore = outcome.score;
          }
          break;
        }
        bestMove = outcome.move;
        bestScore = outcome.score;
        completedDepth = depth;
        if (!outcome.selective && bestScore >= WIN_VALUE - MAX_PLY) break;
      }
      return {
        move: bestMove,
        score: bestScore,
        depth: completedDepth,
        nodes: this.#nodes,
        supported: !this.#unsupported,
      };
    } finally {
      this.#tables = DEFAULT_EVAL_TABLES;
      this.#cacheFutilityUpper = false;
      this.#tuning = DEFAULT_TUNING;
      this.#windowThreat = 0;
      this.#checkTimeout = NO_TIMEOUT;
    }
  }

  #searchRoot(
    depth: number,
    previousBest: number,
    alphaStart: number,
    betaStart: number,
    completedIncumbent: number,
  ): RootSearchOutcome {
    const position = at(this.#positions, 0);
    const buffer = at(this.#moves, 0);
    const count = generateMoves(position, buffer, at(this.#orderKeys, 0));
    if (count === 0) {
      return {
        move: 0,
        score: 0,
        selective: false,
      };
    }
    orderMoves(
      buffer,
      at(this.#orderKeys, 0),
      count,
      0,
      previousBest,
      i32(this.#killers, 0),
      i32(this.#killers, 1),
      this.#history,
      position.active * BOARD_CELLS * BOARD_CELLS,
    );
    const rootKeys = at(this.#orderKeys, 0);

    let alpha = alphaStart;
    let bestMove = 0;
    let bestScore = -INFINITY_SCORE;
    let bestSelective = false;
    let bestVerifiedChallenger = false;
    for (let index = 0; index < count; index += 1) {
      if (index >= 2) selectBest(buffer, rootKeys, index, count);
      const move = i32(buffer, index);
      const turnEpoch = this.#turnEpoch;
      const winner = this.#prepareChild(position, move, 0);
      let score: number;
      let selectiveEpoch = this.#selectiveEpoch;
      let selective: boolean;
      let fullWindowCompleted = index === 0;
      if (index === 0) {
        score = this.#searchPreparedChild(position, winner, 0, depth - 1, alpha, betaStart);
        selective = this.#selectiveEpoch !== selectiveEpoch;
      } else {
        score = this.#searchPreparedChild(position, winner, 0, depth - 1, alpha, alpha + 1);
        selective = this.#selectiveEpoch !== selectiveEpoch;
        if (score > alpha && !this.#isStopped()) {
          if (!selective && this.#turnEpoch === turnEpoch && score >= WIN_VALUE - MAX_PLY) {
            return { move, score, selective: false, provenWin: true };
          }
          selectiveEpoch = this.#selectiveEpoch;
          score = this.#searchPreparedChild(position, winner, 0, depth - 1, alpha, betaStart);
          fullWindowCompleted = true;
          selective = this.#selectiveEpoch !== selectiveEpoch;
        }
      }
      if (this.#isStopped()) break;
      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
        bestSelective = selective;
        bestVerifiedChallenger =
          fullWindowCompleted &&
          score > alpha &&
          completedIncumbent !== 0 &&
          i32(buffer, 0) === completedIncumbent &&
          move !== completedIncumbent;
        if (score > alpha) alpha = score;
      }
      if (alpha >= betaStart) break;
    }
    if (bestMove === 0) {
      bestMove = i32(buffer, 0);
      bestScore = 0;
      bestSelective = true;
    }
    return {
      move: bestMove,
      score: bestScore,
      selective: bestSelective,
      verifiedChallenger: bestVerifiedChallenger,
    };
  }

  #prepareChild(parent: FastPosition, move: number, ply: number): number {
    const child = at(this.#positions, ply + 1);
    child.copyFrom(parent);
    this.#moveAtPly[ply] = move;
    const winner = applyFastMove(child, move);
    if (child.active !== parent.active) this.#turnEpoch += 1;
    if (winner === FAST_MOVE_UNREPRESENTABLE) {
      this.#unsupported = true;
      this.#stopped = true;
    }
    return winner;
  }

  #searchPreparedChild(
    parent: FastPosition,
    winner: number,
    ply: number,
    depth: number,
    alpha: number,
    beta: number,
  ): number {
    const child = at(this.#positions, ply + 1);
    if (winner === FAST_MOVE_UNREPRESENTABLE) return 0;
    if (winner !== -1) {
      return winner === parent.active ? WIN_VALUE - ply : -(WIN_VALUE - ply);
    }
    if (child.active === parent.active) {
      return this.#negamax(depth, ply + 1, alpha, beta);
    }
    return -this.#negamax(depth, ply + 1, -beta, -alpha);
  }

  #negamax(depth: number, ply: number, alphaInput: number, beta: number): number {
    if (!this.#beginWorkUnit()) return 0;
    const position = at(this.#positions, ply);
    if (ply >= MAX_PLY - 2) return this.#staticScore(position);
    if (depth <= 0) return this.#staticScore(position);

    let alpha = alphaInput;
    const commutingMove = this.#commutingMonMoveContext(position, ply);
    const scalar = scalarIndex(position);
    const rawLo = stateKeyLo(position, scalar);
    const rawHi = stateKeyHi(position, scalar);
    const keyLo = rawLo ^ Math.imul(commutingMove, 0x27d4eb2d);
    const keyHi = rawHi ^ Math.imul(commutingMove, 0x165667b1);
    const table = this.#table;
    const slot = table.lookup(keyLo, keyHi);
    let previous: number | undefined;
    let ttMove = 0;
    if (slot !== undefined) {
      previous = table.boundAt(slot);
      if (canReuseBound(previous, depth, alpha, beta, this.#cacheFutilityUpper)) {
        if (isFutilityBound(previous)) this.#selectiveEpoch += 1;
        return boundScore(previous);
      }
      ttMove = table.moveAt(slot);
    }

    const tuning = this.#tuning;
    const buffer = at(this.#moves, ply);
    const keys = at(this.#orderKeys, ply);
    let count = this.#moveCache.generate(position, buffer, keys, rawLo, rawHi);
    if (count === 0) return this.#staticScore(position, rawLo, rawHi);
    count = orderMoves(
      buffer,
      keys,
      count,
      commutingMove,
      ttMove,
      i32(this.#killers, ply * 2),
      i32(this.#killers, ply * 2 + 1),
      this.#history,
      position.active * BOARD_CELLS * BOARD_CELLS,
    );

    let moveLimit = count;
    if (tuning.moveCountPruning && depth <= tuning.moveCountDepth) {
      const allowed = tuning.moveCountBase + tuning.moveCountFactor * depth;
      if (allowed < moveLimit) moveLimit = allowed;
    }
    const futilityEnabled = depth <= 2;
    if (futilityEnabled && !this.#beginWorkUnit()) return 0;
    if (this.#isStopped()) return 0;
    let futilityKnown = false;
    let futile = false;
    let futilityEnvelope = 0;
    let usedFutilityPruning = false;

    let bestScore = -INFINITY_SCORE;
    let bestMove = 0;
    const selectiveEpoch = this.#selectiveEpoch;
    for (let index = 0; index < count; index += 1) {
      if (index >= 2) selectBest(buffer, keys, index, count);
      const move = i32(buffer, index);
      const tactical = i32(keys, index) >= TACTICAL_THRESHOLD;
      if (!tactical && bestMove !== 0) {
        let pruned = index >= moveLimit;
        if (!pruned && futilityEnabled) {
          if (!futilityKnown) {
            futilityEnvelope = this.#evaluateStatic(position, rawLo, rawHi) + tuning.futilityMargin * depth;
            futile = futilityEnvelope <= alphaInput;
            futilityKnown = true;
          }
          pruned = futile;
          if (futile) usedFutilityPruning = true;
        }
        if (pruned) {
          this.#selectiveEpoch += 1;
          break;
        }
      }

      const winner = this.#prepareChild(position, move, ply);
      let score: number;
      if (index === 0) {
        score = this.#searchPreparedChild(position, winner, ply, depth - 1, alpha, beta);
      } else {
        let reduction = 0;
        if (tuning.lateMoveReduction && !tactical && depth >= 3 && index >= tuning.lateMoveIndex) {
          reduction = index >= tuning.lateMoveDeepIndex ? 2 : 1;
          if (reduction >= depth) reduction = depth - 1;
        }
        score = this.#searchPreparedChild(position, winner, ply, depth - 1 - reduction, alpha, alpha + 1);
        if (!this.#isStopped() && score > alpha && (reduction > 0 || score < beta)) {
          score = this.#searchPreparedChild(position, winner, ply, depth - 1, alpha, beta);
        }
      }
      if (this.#isStopped()) return 0;
      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
      }
      if (score > alpha) alpha = score;
      if (alpha >= beta) {
        this.#recordCutoff(position, move, ply, depth, tactical);
        break;
      }
    }

    if (bestMove === 0) return this.#staticScore(position);

    if (previous === undefined || depth >= boundDepth(previous)) {
      const bound = transpositionBound(
        depth,
        bestScore,
        alphaInput,
        beta,
        this.#selectiveEpoch !== selectiveEpoch,
        this.#cacheFutilityUpper,
        usedFutilityPruning ? futilityEnvelope : undefined,
      );
      if (bound !== undefined) table.store(keyLo, keyHi, bound, bestMove);
    }
    return bestScore;
  }

  // Disjoint mon sub-moves commute, so one ascending permutation preserves every reachable move set.
  #commutingMonMoveContext(position: FastPosition, ply: number): number {
    if (ply === 0) return 0;
    const previous = i32(this.#moveAtPly, ply - 1);
    return moveType(previous) === MOVE_MON && at(this.#positions, ply - 1).active === position.active
      ? previous
      : 0;
  }

  #findFinish(ply: number, maxDepth: number, limit: number, monLimit?: number): number {
    if (ply === maxDepth || this.#nodes >= limit) return 0;
    const position = at(this.#positions, ply);
    const moves = at(this.#moves, ply);
    const keys = at(this.#orderKeys, ply);
    const count = generateFinishes(position, moves, keys, monLimit);
    for (let i = 0; i < count; i += 1) {
      if (this.#nodes >= limit || !this.#beginWorkUnit()) break;
      selectBest(moves, keys, i, count);
      const winner = this.#prepareChild(position, i32(moves, i), ply);
      if (winner === position.active) return ply + 1;
      if (this.#isStopped()) return 0;
      if (at(this.#positions, ply + 1).active !== position.active) continue;
      const finish = this.#findFinish(ply + 1, maxDepth, limit, monLimit);
      if (finish !== 0) return finish;
    }
    return 0;
  }

  #isStopped(): boolean {
    return this.#stopped;
  }

  #beginWorkUnit(): boolean {
    if (this.#stopped) return false;
    if (this.#nodes >= this.#nodeLimit) {
      this.#stopped = true;
      return false;
    }
    this.#nodes += 1;
    if ((this.#nodes & TIMEOUT_CHECK_MASK) === 0 && this.#checkTimeout()) {
      this.#stopped = true;
      return false;
    }
    return true;
  }

  #evaluateStatic(position: FastPosition, precomputedKeyLo?: number, precomputedKeyHi?: number): number {
    let keyLo = precomputedKeyLo;
    let keyHi = precomputedKeyHi;
    if (keyLo === undefined || keyHi === undefined) {
      const scalar = scalarIndex(position);
      keyLo = stateKeyLo(position, scalar);
      keyHi = stateKeyHi(position, scalar);
    }
    const slot = ((keyLo ^ (keyHi * 3)) & EVAL_CACHE_MASK) << 2;
    const cache = this.#evalCache;
    let value: number;
    if (
      i32(cache, slot + 2) === this.#evalEpoch &&
      i32(cache, slot) === keyLo &&
      i32(cache, slot + 1) === keyHi
    ) {
      value = i32(cache, slot + 3) / 2;
    } else {
      value = evaluateWithTables(position, this.#tables, this.#windowThreat);
      if (value > MAX_NONTERMINAL_SCORE) value = MAX_NONTERMINAL_SCORE;
      else if (value < -MAX_NONTERMINAL_SCORE) value = -MAX_NONTERMINAL_SCORE;
      cache[slot] = keyLo;
      cache[slot + 1] = keyHi;
      cache[slot + 2] = this.#evalEpoch;
      cache[slot + 3] = value * 2;
    }
    return position.active === 0 ? value : -value;
  }

  #staticScore(position: FastPosition, precomputedKeyLo?: number, precomputedKeyHi?: number): number {
    if (!this.#beginWorkUnit()) return 0;
    return this.#evaluateStatic(position, precomputedKeyLo, precomputedKeyHi);
  }

  #recordCutoff(position: FastPosition, move: number, ply: number, depth: number, tactical: boolean): void {
    if (tactical) return;
    const killerIndex = ply * 2;
    if (i32(this.#killers, killerIndex) !== move) {
      this.#killers[killerIndex + 1] = i32(this.#killers, killerIndex);
      this.#killers[killerIndex] = move;
    }
    const historyIndex =
      position.active * BOARD_CELLS * BOARD_CELLS + moveFrom(move) * BOARD_CELLS + moveTo(move);
    const updated = i32(this.#history, historyIndex) + depth * depth;
    this.#history[historyIndex] = updated > 1 << 20 ? 1 << 20 : updated;
  }
}
