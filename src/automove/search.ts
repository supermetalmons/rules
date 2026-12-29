import { MONS_MOVES_PER_TURN, TARGET_SCORE } from "../engine/board/config.js";
import { BOARD_CELLS } from "../engine/board/geometry.js";
import {
  COLOR_COUNT,
  KIND_DRAINER,
  KIND_SPIRIT,
  POOL_INDICES,
  at,
  cellMana,
  i32,
  monId,
} from "./board.js";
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
import {
  MAX_MOVES,
  TACTICAL_THRESHOLD,
  generateFinishes,
  generateMoves,
} from "./moves.js";
import { shouldKeepPool, generatePoolFinishes } from "./pool-finishes.js";
import { TurnSearch, canPlanTurns, isFastSearch } from "./turn-search.js";
import {
  FastPosition,
  FAST_MOVE_UNREPRESENTABLE,
  MOVE_MON,
  moveFrom,
  applyFastMove,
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
import { ManaCache } from "./mana-evaluation.js";
import {
  QUIET_TAIL,
  canDeferTail,
  orderingHint,
  orderMoves,
  recordCutoff,
  selectBest,
} from "./ordering.js";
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

const EVAL_CACHE_ENTRIES = 1 << 16;
const EVAL_CACHE_MASK = EVAL_CACHE_ENTRIES - 1;
const EVAL_CACHE_EPOCH_LIMIT = 1 << 30;
const TIMEOUT_CHECK_MASK = 2_047;
const FINISH_NODE_LIMIT = 512;
const POOL_NODE_LIMIT = 768;
const TRUNCATED_POOL = -1;
const INFINITY_SCORE = WIN_VALUE * 2;
const NO_TIMEOUT = (): boolean => false;
const PLY_SLOTS = { length: MAX_PLY + 1 };
const moveBuffer = () => new Int32Array(MAX_MOVES);
type StopReason = "win" | "limit" | "deadline" | "unsupported";
type SearchOutcome = {
  readonly move: number;
  readonly score: number;
  readonly depth: number;
  readonly nodes: number;
  readonly supported: boolean;
};

type RootSearchOutcome = Pick<SearchOutcome, "move" | "score"> & {
  readonly verifiedChallenger?: boolean;
};

export class FastSearcher {
  readonly #positions = Array.from(PLY_SLOTS, () => new FastPosition());
  readonly #moves = Array.from(PLY_SLOTS, moveBuffer);
  readonly #orderKeys = Array.from(PLY_SLOTS, moveBuffer);
  readonly #table = new TranspositionTable();
  readonly #moveCache = new MoveCache();
  readonly #manaCache = new ManaCache();
  readonly #turns = new TurnSearch();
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
  #stop: StopReason | undefined;
  #selectiveEpoch = 0;
  #winLength = 0;
  #replyPool = 0;
  #checkTimeout: () => boolean = NO_TIMEOUT;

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
    this.#stop = undefined;
    this.#selectiveEpoch = 0;
    if (positionWinner(this.root) !== -1) {
      return { move: 0, score: 0, depth: 0, nodes: 0, supported: true };
    }

    this.#tables = memoizedEvalTables(normalizedWeights);
    this.#cacheFutilityUpper = normalizedWeights === NORMAL_WEIGHTS;
    this.#tuning = tuning;
    this.#windowThreat = tuning.winsNextTurnThreat;
    // The position key excludes the weights, threat tuning and static layout.
    const changed =
      normalizedWeights !== this.#evalCacheWeights ||
      this.#windowThreat !== this.#evalCacheThreat;
    if (changed || !sameSquares(this.#evalCacheSquares, this.root.squares)) {
      this.#evalCacheWeights = normalizedWeights;
      this.#evalCacheThreat = this.#windowThreat;
      this.#evalCacheSquares = this.root.squares;
      if (this.#evalEpoch >= EVAL_CACHE_EPOCH_LIMIT) {
        this.#evalEpoch = 0;
        this.#evalCache.fill(0);
      }
      this.#evalEpoch += 1;
    }
    this.#nodes = 0;
    this.#nodeLimit = maxNodes;
    this.#checkTimeout = checkTimeout;
    this.#moveCache.beginSearch();
    try {
      this.#killers.fill(0);
      this.#history.fill(0);

      let bestMove = 0;
      let bestScore = 0;
      let completedDepth = 0;
      let resumed = false;
      for (let depth = 1; depth <= maxDepth && !this.#isStopped();) {
        if (depth === 2) {
          if (
            this.#nodes >= this.#nodeLimit ||
            !this.#table.prepare(this.#checkTimeout, maxNodes)
          ) {
            this.#stop = this.#nodes >= this.#nodeLimit ? "limit" : "deadline";
            break;
          }
        }
        if (depth === 3 && !resumed) {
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
          if (length) return this.#win(length);
          if (this.#isStopped()) break;
          if (canPlanTurns(maxDepth, maxNodes)) {
            length = this.#findPoolFinish(0, maxDepth);
            if (length) return this.#win(length);
            if (this.#isStopped()) break;
            this.#nodeLimit = Math.trunc(maxNodes / 8);
          }
        }
        const delta =
          completedDepth && depth >= tuning.aspirationMinDepth
            ? tuning.aspirationDelta
            : 0;
        let alphaStart = delta ? bestScore - delta : -INFINITY_SCORE;
        let betaStart = delta ? bestScore + delta : INFINITY_SCORE;
        let outcome = this.#searchRoot(
          depth,
          bestMove,
          alphaStart,
          betaStart,
          bestMove,
        );
        for (let attempt = 0; delta && outcome.move && !this.#isStopped(); attempt++) {
          const { score } = outcome;
          if (score <= alphaStart)
            alphaStart = attempt ? -INFINITY_SCORE : score - 2 * delta;
          else if (score >= betaStart)
            betaStart = attempt ? INFINITY_SCORE : score + 2 * delta;
          else break;
          outcome = this.#searchRoot(
            depth,
            outcome.move,
            alphaStart,
            betaStart,
            bestMove,
          );
        }
        if (this.#isStopped("win")) return this.#win(this.#winLength);
        if (outcome.move === 0) break;
        if (!this.#isStopped()) {
          bestMove = outcome.move;
          bestScore = outcome.score;
          completedDepth = depth;
          depth++;
          continue;
        }
        if (
          completedDepth === 0 ||
          (this.#tables.learnedPro !== undefined &&
            outcome.verifiedChallenger &&
            !this.#isStopped("unsupported"))
        ) {
          bestMove = outcome.move;
          bestScore = outcome.score;
        }
        if (this.#nodeLimit === maxNodes || !this.#isStopped("limit")) break;
        this.#nodeLimit = maxNodes;
        this.#stop = undefined;
        this.#replyPool = 0;
        const plan = this.#turns.select(this.root, maxDepth, maxNodes, {
          fallback: bestMove,
          spend: () => this.#beginWorkUnit(),
          evaluate: (position, lo, hi) => this.#evaluateStatic(position, lo, hi),
          canWin: (position, depth, reply) => {
            at(this.#positions, 1).copyFrom(position);
            const end =
              this.#findFinish(1, depth + 1, this.#nodes + 96, MONS_MOVES_PER_TURN) ||
              this.#findFinish(1, depth + 1, this.#nodes + 96) ||
              this.#findPoolFinish(1, depth + 1, reply);
            if (reply && end) this.#turns.rememberReply(this.#moveAtPly, end);
            return end !== 0;
          },
        });
        if (this.#turns.unsupported) this.#stop = "unsupported";
        if (plan) return this.#result(plan.move, plan.score, plan.depth);
        // All retained plans can lose while a pruned first move still defends.
        resumed = true;
      }
      return this.#result(
        bestMove,
        Math.min(bestScore, MAX_NONTERMINAL_SCORE),
        completedDepth,
      );
    } finally {
      this.#tables = DEFAULT_EVAL_TABLES;
      this.#cacheFutilityUpper = false;
      this.#tuning = DEFAULT_TUNING;
      this.#windowThreat = 0;
      this.#checkTimeout = NO_TIMEOUT;
    }
  }

  #result(move: number, score: number, depth: number): SearchOutcome {
    return {
      move,
      score,
      depth,
      nodes: this.#nodes,
      supported: !this.#isStopped("unsupported"),
    };
  }

  #win(length: number): SearchOutcome {
    return this.#result(i32(this.#moveAtPly, 0), WIN_VALUE - length + 1, length);
  }

  #searchRoot(
    depth: number,
    previousBest: number,
    alphaStart: number,
    betaStart: number,
    completedIncumbent: number,
  ): RootSearchOutcome {
    const position = this.root;
    const buffer = at(this.#moves, 0);
    const keys = at(this.#orderKeys, 0);
    const count = generateMoves(position, buffer, keys);
    if (count === 0) return { move: 0, score: 0 };
    const killerA = i32(this.#killers, 0);
    const killerB = i32(this.#killers, 1);
    const base = position.active * BOARD_CELLS * BOARD_CELLS;
    orderMoves(
      buffer,
      keys,
      count,
      0,
      previousBest,
      killerA,
      killerB,
      this.#history,
      base,
    );
    let alpha = alphaStart;
    let bestMove = 0;
    let bestScore = -INFINITY_SCORE;
    let bestVerifiedChallenger = false;
    for (let index = 0; index < count; index += 1) {
      if (index >= 2) selectBest(buffer, keys, index, count);
      const move = i32(buffer, index);
      const winner = this.#prepareChild(position, move, 0);
      const beta = index === 0 ? betaStart : alpha + 1;
      let score = this.#searchPreparedChild(
        position,
        winner,
        0,
        depth - 1,
        alpha,
        beta,
      );
      if (index !== 0 && score > alpha && !this.#isStopped()) {
        score = this.#searchPreparedChild(
          position,
          winner,
          0,
          depth - 1,
          alpha,
          betaStart,
        );
      }
      if (this.#isStopped()) break;
      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
        const incumbent =
          completedIncumbent !== 0 && i32(buffer, 0) === completedIncumbent;
        bestVerifiedChallenger =
          score > alpha && incumbent && move !== completedIncumbent;
        if (score > alpha) alpha = score;
      }
      if (alpha >= betaStart) break;
    }
    if (bestMove === 0) return { move: i32(buffer, 0), score: 0 };
    return {
      move: bestMove,
      score: bestScore,
      verifiedChallenger: bestVerifiedChallenger,
    };
  }

  #prepareChild(parent: FastPosition, move: number, ply: number): number {
    const child = at(this.#positions, ply + 1);
    child.copyFrom(parent);
    this.#moveAtPly[ply] = move;
    const winner = applyFastMove(child, move);
    if (winner === FAST_MOVE_UNREPRESENTABLE) this.#stop = "unsupported";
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
      if (winner === this.root.active && this.#originalTurn(ply)) {
        this.#winLength = ply + 1;
        this.#stop = "win";
      }
      return winner === parent.active ? WIN_VALUE - ply : -(WIN_VALUE - ply);
    }
    if (child.active === parent.active) {
      return this.#negamax(depth, ply + 1, alpha, beta);
    }
    return -this.#negamax(depth, ply + 1, -beta, -alpha);
  }

  #originalTurn(ply: number): boolean {
    for (let i = 1; i <= ply; i++) {
      if (at(this.#positions, i).active !== this.root.active) return false;
    }
    return true;
  }

  #negamax(depth: number, ply: number, alphaInput: number, beta: number): number {
    if (!this.#beginWorkUnit()) return 0;
    const position = at(this.#positions, ply);
    if (ply >= MAX_PLY - 2 || depth <= 0) return this.#staticScore(position);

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
    let hint = 0;
    if (slot !== undefined) {
      previous = table.boundAt(slot);
      if (canReuseBound(previous, depth, alpha, beta, this.#cacheFutilityUpper)) {
        if (isFutilityBound(previous)) this.#selectiveEpoch += 1;
        return boundScore(previous);
      }
      hint = table.moveAt(slot);
    }

    const tuning = this.#tuning;
    const buffer = at(this.#moves, ply);
    const keys = at(this.#orderKeys, ply);

    const killerA = i32(this.#killers, ply * 2);
    const killerB = i32(this.#killers, ply * 2 + 1);
    const ttMove = hint & ~QUIET_TAIL;
    const moveLimit =
      tuning.moveCountPruning && depth <= tuning.moveCountDepth
        ? tuning.moveCountBase + tuning.moveCountFactor * depth
        : MAX_MOVES;
    const futilityEnabled = depth <= 2;
    if (futilityEnabled && !this.#beginWorkUnit()) return 0;
    let envelope: number | undefined;
    if (futilityEnabled && canDeferTail(position, hint, killerA, killerB)) {
      envelope =
        this.#evaluateStatic(position, rawLo, rawHi) + tuning.futilityMargin * depth;
    }
    const skipTail = envelope !== undefined && envelope <= alphaInput;
    let count = 1;
    if (!skipTail) {
      count = this.#moveCache.generate(position, buffer, keys, rawLo, rawHi);
      if (count === 0)
        return futilityEnabled
          ? this.#evaluateStatic(position, rawLo, rawHi)
          : this.#staticScore(position, rawLo, rawHi);
      const base = position.active * BOARD_CELLS * BOARD_CELLS;
      count = orderMoves(
        buffer,
        keys,
        count,
        commutingMove,
        ttMove,
        killerA,
        killerB,
        this.#history,
        base,
      );
    }
    let prunedAt: number | undefined;
    let bestScore = -INFINITY_SCORE;
    let bestMove = 0;
    const selectiveEpoch = this.#selectiveEpoch;
    for (let index = 0; index < count; index += 1) {
      if (index >= 2) selectBest(buffer, keys, index, count);

      const move = skipTail ? ttMove : i32(buffer, index);
      const tactical = skipTail || i32(keys, index) >= TACTICAL_THRESHOLD;
      if (!tactical && bestMove !== 0) {
        if (index < moveLimit && futilityEnabled) {
          envelope ??=
            this.#evaluateStatic(position, rawLo, rawHi) +
            tuning.futilityMargin * depth;
          if (envelope <= alphaInput) prunedAt = envelope;
        }
        if (index >= moveLimit || prunedAt !== undefined) {
          this.#selectiveEpoch += 1;
          break;
        }
      }

      const winner = this.#prepareChild(position, move, ply);
      let score: number;
      if (index === 0) {
        score = this.#searchPreparedChild(
          position,
          winner,
          ply,
          depth - 1,
          alpha,
          beta,
        );
      } else {
        let reduction = 0;
        if (
          tuning.lateMoveReduction &&
          !tactical &&
          depth >= 3 &&
          index >= tuning.lateMoveIndex
        ) {
          reduction = index >= tuning.lateMoveDeepIndex ? 2 : 1;
          if (reduction >= depth) reduction = depth - 1;
        }
        score = this.#searchPreparedChild(
          position,
          winner,
          ply,
          depth - 1 - reduction,
          alpha,
          alpha + 1,
        );
        if (!this.#isStopped() && score > alpha && (reduction > 0 || score < beta)) {
          score = this.#searchPreparedChild(
            position,
            winner,
            ply,
            depth - 1,
            alpha,
            beta,
          );
        }
      }
      if (this.#isStopped()) return 0;
      if (score > bestScore) {
        bestScore = score;
        bestMove = move;
      }
      if (score > alpha) alpha = score;
      if (alpha >= beta) {
        recordCutoff(
          this.#killers,
          this.#history,
          position,
          move,
          ply,
          depth,
          tactical,
        );
        break;
      }
    }

    if (bestMove === 0) return this.#staticScore(position);
    if (skipTail && alpha < beta) {
      this.#selectiveEpoch += 1;
      if (moveLimit > 1) prunedAt = envelope;
    }

    if (previous === undefined || depth >= boundDepth(previous)) {
      const selective = this.#selectiveEpoch !== selectiveEpoch;
      const cacheUpper = this.#cacheFutilityUpper;
      const bound = transpositionBound(
        depth,
        bestScore,
        alphaInput,
        beta,
        selective,
        cacheUpper,
        prunedAt,
      );
      if (bound !== undefined) {
        table.store(
          keyLo,
          keyHi,
          bound,
          skipTail ? hint : orderingHint(bestMove, buffer, keys, count),
        );
      }
    }
    return bestScore;
  }

  // Disjoint mon sub-moves commute, so one ascending permutation preserves every reachable move set.
  #commutingMonMoveContext(position: FastPosition, ply: number): number {
    if (ply === 0) return 0;
    const previous = i32(this.#moveAtPly, ply - 1);
    return moveType(previous) === MOVE_MON &&
      at(this.#positions, ply - 1).active === position.active
      ? previous
      : 0;
  }

  #findPoolFinish(ply: number, depth: number, reply = false): number {
    const splitAt = ply === 0 || reply ? ply : -1;
    const budget = splitAt >= 0 ? POOL_NODE_LIMIT : 96;
    const limit = this.#nodes + POOL_INDICES.length * budget;
    const start = reply ? this.#replyPool : 0;
    let retry = -1;
    let leastWork = Infinity;
    for (let i = 0; i < POOL_INDICES.length; i++) {
      const index = (start + i) % POOL_INDICES.length;
      const pool = i32(POOL_INDICES, index);
      this.#turns.beginPass();
      const before = this.#nodes;
      const length = this.#findFinish(
        ply,
        depth,
        before + budget,
        undefined,
        pool,
        splitAt,
      );
      if (this.#isStopped()) return 0;
      if (length > 0) {
        if (reply) this.#replyPool = index;
        return length;
      }
      const spent = this.#nodes - before;
      if (length === TRUNCATED_POOL && spent < leastWork) {
        leastWork = spent;
        retry = index;
      }
    }
    if (retry < 0) return 0;
    const { active, whiteScore, blackScore, potions } = at(this.#positions, ply);
    const lastStep =
      this.root.monsMoves === MONS_MOVES_PER_TURN && this.root.actionsUsed > 0;
    const canBorrow = (active ? blackScore : whiteScore) + 3 >= TARGET_SCORE;
    const fastPotions = isFastSearch(this.#nodeLimit) ? i32(potions, active) : 0;
    const retryBudget =
      lastStep && fastPotions ? Math.min(budget, 128 * fastPotions) : budget;
    const extra = Math.max(budget - leastWork, canBorrow ? retryBudget : 0);
    const end = reply ? Math.min(limit, this.#nodes + extra) : limit;
    if (this.#nodes >= end) return 0;
    // The first pass marked partially explored positions as seen.
    this.#turns.beginPass();
    const length = this.#findFinish(
      ply,
      depth,
      end,
      undefined,
      i32(POOL_INDICES, retry),
      ply + 1,
    );
    if (length && reply) this.#replyPool = retry;
    return length;
  }

  #findFinish(
    ply: number,
    maxDepth: number,
    limit: number,
    monLimit?: number,
    pool?: number,
    splitAt = -1,
  ): number {
    if (ply === maxDepth || this.#nodes >= limit || this.#isStopped()) return 0;
    const position = at(this.#positions, ply);
    const moves = at(this.#moves, ply);
    const keys = at(this.#orderKeys, ply);
    const count =
      pool === undefined
        ? generateFinishes(position, moves, keys, monLimit)
        : generatePoolFinishes(position, moves, keys, pool);
    let truncated = false;
    for (let i = 0; i < count; i += 1) {
      if (this.#nodes >= limit || !this.#beginWorkUnit()) break;
      selectBest(moves, keys, i, count);
      const move = i32(moves, i);
      const winner = this.#prepareChild(position, move, ply);
      if (winner === position.active) return ply + 1;
      if (this.#isStopped()) return 0;
      const child = at(this.#positions, ply + 1);
      if (child.active !== position.active) continue;
      if (pool !== undefined) {
        const scalar = scalarIndex(child);
        if (this.#turns.repeated(stateKeyLo(child, scalar), stateKeyHi(child, scalar)))
          continue;
      }
      const scored =
        child.whiteScore !== position.whiteScore ||
        child.blackScore !== position.blackScore;
      const nextPool =
        scored && pool !== undefined && !shouldKeepPool(child, pool) ? undefined : pool;
      let end = limit;
      if (ply === splitAt && i + 1 < count) {
        const { active, monLocations, cells, potions, monsMoves } = position;
        const from = moveFrom(move);
        const approach =
          moveType(move) === MOVE_MON &&
          from === i32(monLocations, monId(KIND_SPIRIT, active));
        const score = active ? position.blackScore : position.whiteScore;
        const onePointReply = active !== this.root.active && score + 1 >= TARGET_SCORE;
        const urgent = approach && !onePointReply && i32(keys, i) >= TACTICAL_THRESHOLD;
        const held = cellMana(cells[from] ?? 0);
        const drainer = i32(monLocations, monId(KIND_DRAINER, active));
        const splitScore =
          score + 2 === TARGET_SCORE && cellMana(cells[drainer] ?? 0) === active + 1;
        const relay = (urgent && !splitScore) || (held && held !== active + 1);
        const available = i === 0 ? i32(potions, active) : 0;
        const committed = ply === 0 && monsMoves > 0 && available > 0 && relay;
        const extended = available >= (urgent ? 1 : 2);
        const tied = i > 0 && approach && keys[i] === keys[0];
        const fraction = committed ? 0.75 : extended ? 0.5 : tied ? 1 / 3 : 0.25;
        const share = Math.trunc((limit - this.#nodes) * fraction);
        end = Math.min(limit, this.#nodes + Math.max(16, share));
      }
      const finish = this.#findFinish(
        ply + 1,
        maxDepth,
        end,
        monLimit,
        nextPool,
        splitAt,
      );
      if (finish > 0) return finish;
      if (end < limit && this.#nodes === end) truncated = true;
    }
    return truncated ? TRUNCATED_POOL : 0;
  }

  #isStopped(reason?: StopReason): boolean {
    return reason === undefined ? this.#stop !== undefined : this.#stop === reason;
  }

  #beginWorkUnit(): boolean {
    if (this.#stop !== undefined) return false;
    if (this.#nodes >= this.#nodeLimit) {
      this.#stop = "limit";
      return false;
    }
    this.#nodes += 1;
    if ((this.#nodes & TIMEOUT_CHECK_MASK) === 0 && this.#checkTimeout()) {
      this.#stop = "deadline";
      return false;
    }
    return true;
  }

  #evaluateStatic(position: FastPosition, keyLo?: number, keyHi?: number): number {
    if (keyLo === undefined || keyHi === undefined) {
      const scalar = scalarIndex(position);
      keyLo = stateKeyLo(position, scalar);
      keyHi = stateKeyHi(position, scalar);
    }
    const slot = ((keyLo ^ (keyHi * 3)) & EVAL_CACHE_MASK) << 2;
    const cache = this.#evalCache;
    let value: number;
    if (
      cache[slot + 2] === this.#evalEpoch &&
      cache[slot] === keyLo &&
      cache[slot + 1] === keyHi
    ) {
      value = i32(cache, slot + 3) / 2;
    } else {
      value = evaluateWithTables(
        position,
        this.#tables,
        this.#windowThreat,
        this.#manaCache,
      );
      if (value > MAX_NONTERMINAL_SCORE) value = MAX_NONTERMINAL_SCORE;
      else if (value < -MAX_NONTERMINAL_SCORE) value = -MAX_NONTERMINAL_SCORE;
      cache[slot] = keyLo;
      cache[slot + 1] = keyHi;
      cache[slot + 2] = this.#evalEpoch;
      cache[slot + 3] = value * 2;
    }
    return position.active === 0 ? value : -value;
  }

  #staticScore(
    position: FastPosition,
    precomputedKeyLo?: number,
    precomputedKeyHi?: number,
  ): number {
    if (!this.#beginWorkUnit()) return 0;
    return this.#evaluateStatic(position, precomputedKeyLo, precomputedKeyHi);
  }
}
