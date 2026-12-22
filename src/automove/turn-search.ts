import {
  ACTIONS_PER_TURN,
  MANA_MOVES_PER_TURN,
  MONS_MOVES_PER_TURN,
} from "../engine/board/config.js";
import { BOARD_CENTER_INDEX } from "../engine/board/geometry.js";
import { allocateWorkspace } from "./allocation.js";
import {
  KIND_ANGEL,
  KIND_DRAINER,
  KIND_SPIRIT,
  POOL_DISTANCE,
  SUPERMANA_BASE_INDEX,
  at,
  cellCooldown,
  cellMana,
  chebyshev,
  i32,
  monId,
  u16,
  u8,
} from "./board.js";
import { WIN_VALUE, defensePriority } from "./evaluation.js";
import { generateMoves, MAX_MOVES } from "./moves.js";
import { MAX_NONTERMINAL_SCORE } from "./search-tuning.js";
import {
  applyFastMove,
  FAST_MOVE_UNREPRESENTABLE,
  FastPosition,
  MOVE_MANA,
  MOVE_MON,
  moveFrom,
  moveTo,
  moveType,
} from "./state.js";
import { scalarIndex, stateKeyHi, stateKeyLo } from "./transposition.js";

type Work = {
  readonly fallback?: number;
  spend(): boolean;
  evaluate(position: FastPosition, lo: number, hi: number): number;
  canWin(position: FastPosition, depth: number, reply?: boolean): boolean;
};

function angelCentrality(position: FastPosition, color: number): number {
  const angel = i32(position.monLocations, monId(KIND_ANGEL, color));
  if (angel < 0 || cellCooldown(u16(position.cells, angel)) !== 0) return 0;
  return BOARD_CENTER_INDEX - chebyshev(angel, SUPERMANA_BASE_INDEX);
}

function nearestManaFirst(a: number, b: number): number {
  return u8(POOL_DISTANCE, moveFrom(a)) - u8(POOL_DISTANCE, moveFrom(b));
}

function walkPriority(
  root: FastPosition,
  parent: FastPosition,
  move: number,
  first: number,
): number {
  const from = moveFrom(move);
  const to = moveTo(move);
  const pool = u8(POOL_DISTANCE, to);
  const item = u16(parent.cells, to);
  const pickup = cellMana(item);
  const sameMana = pickup !== 0 && cellMana(u16(parent.cells, from)) === pickup;
  const useful = item && (!sameMana || pool < u8(POOL_DISTANCE, from));
  let priority = useful ? root.manaCount + 1 : 0;
  let guardedPool = -1;
  if (root.monsMoves <= MONS_MOVES_PER_TURN - 2) {
    const enemy = root.active ^ 1;
    const drainer = i32(root.monLocations, monId(KIND_DRAINER, enemy));
    const spirit = i32(root.monLocations, monId(KIND_SPIRIT, enemy));
    const distance = drainer < 0 ? Infinity : chebyshev(drainer, to);
    if (distance === 2 && u8(POOL_DISTANCE, drainer) === 0) guardedPool = drainer;
    if (pool === 0) priority += 8;
    else if (distance === 1) priority += 5;
    else if (spirit >= 0 && chebyshev(spirit, to) === 1)
      priority += u8(POOL_DISTANCE, spirit) === 0 ? 8 : 4;
    else if (from === moveTo(first))
      priority += pool === 1 && distance <= MONS_MOVES_PER_TURN ? 7 : 2;
  }
  for (let i = 0; i < root.manaCount; i++) {
    const mana = i32(root.manaIndices, i);
    if (chebyshev(mana, to) === 1)
      priority += guardedPool >= 0 && chebyshev(guardedPool, mana) === 3 ? 11 : 1;
  }
  return priority;
}

class Line {
  readonly position = new FastPosition();
  move = 0;
  score = 0;
  depth = 0;
}

class Beam {
  readonly lines: Line[] = [];
  size = 0;

  constructor(private readonly groupByMove = false) {}

  add(
    position: FastPosition,
    move: number,
    score: number,
    depth: number,
    limit: number,
    spacing = 0,
    reserve?: Beam,
  ): void {
    const lines = this.lines;
    if (this.size === limit && score <= at(lines, limit - 1).score) return;
    let slot = this.size;
    if (spacing) {
      const band = Math.trunc(score / spacing);
      for (let i = 0; i < this.size; i++) {
        const peer = at(lines, i);
        if (this.groupByMove && peer.move !== move) continue;
        if (Math.trunc(peer.score / spacing) !== band) continue;
        const backup = peer.move === move ? undefined : reserve;
        if (peer.score >= score) {
          backup?.add(position, move, score, depth, limit, spacing);
          return;
        }
        backup?.add(peer.position, peer.move, peer.score, peer.depth, limit, spacing);
        slot = i;
        break;
      }
    }
    if (slot === limit) slot--;
    if (slot === lines.length) allocateWorkspace(() => lines.push(new Line()));
    if (slot === this.size) this.size++;
    const line = at(lines, slot);
    while (slot > 0 && at(lines, slot - 1).score < score) {
      lines[slot] = at(lines, slot - 1);
      slot--;
    }
    lines[slot] = line;
    line.position.copyFrom(position);
    line.move = move;
    line.score = score;
    line.depth = depth;
  }
}

const SEEN_SIZE = 16_384;
const FAST = { width: 26, plans: 20, replyWidth: 6, replies: 2, followWidth: 4 };
const NORMAL = { width: 68, plans: 44, replyWidth: 14, replies: 2, followWidth: 7 };
const PRO = { width: 188, plans: 92, replyWidth: 52, replies: 3, followWidth: 22 };

export function canPlanTurns(depth: number, nodes: number): boolean {
  const turn = MONS_MOVES_PER_TURN + MANA_MOVES_PER_TURN + ACTIONS_PER_TURN;
  return depth >= 3 * turn && nodes >= 32_768;
}

export class TurnSearch {
  readonly #first = new Beam();
  readonly #second = new Beam();
  readonly #plans = new Beam();
  readonly #reserve = new Beam(true);
  readonly #replies = new Beam();
  readonly #follow = new Beam();
  readonly #moves = new Int32Array(MAX_MOVES);
  readonly #keys = new Int32Array(MAX_MOVES);
  readonly #child = new FastPosition();
  readonly #seen = new Int32Array(SEEN_SIZE * 3);
  #generation = 0;
  #spacing = 0;
  unsupported = false;

  beginPass(): void {
    if (this.#generation === 0x7fff_ffff) {
      this.#seen.fill(0);
      this.#generation = 0;
    }
    this.#generation++;
  }

  repeated(lo: number, hi: number): boolean {
    const slot = 3 * ((lo ^ hi) & (SEEN_SIZE - 1));
    const seen = this.#seen;
    const sameKey = seen[slot + 1] === lo && seen[slot + 2] === hi;
    if (seen[slot] === this.#generation && sameKey) return true;
    seen[slot] = this.#generation;
    seen[slot + 1] = lo;
    seen[slot + 2] = hi;
    return false;
  }

  select(
    root: FastPosition,
    depth: number,
    nodes: number,
    work: Work,
  ): { move: number; score: number; depth: number } | undefined {
    this.unsupported = false;
    const profile = nodes < 100_000 ? FAST : nodes < 500_000 ? NORMAL : PRO;
    const { width, plans, replyWidth, replies, followWidth } = profile;
    this.#spacing = profile === PRO ? 52 : 160;
    this.#reserve.size = 0;
    if (!this.#turn(root, depth, width, width, this.#plans, work)) return;
    let best = at(this.#plans.lines, 0);
    if (best.score > MAX_NONTERMINAL_SCORE) {
      return { move: best.move, score: best.score, depth: best.depth };
    }
    let value = -Infinity;
    let fallbackLoses = false;
    let alternative: Line | undefined;
    const count = this.#plans.size;
    const total = count + this.#reserve.size;
    const searchReplies = ({ position, depth: used }: Line) =>
      this.#turn(position, depth - used, replyWidth, replies, this.#replies, work);
    let rejected = 0;
    candidates: for (let i = 0; i < total; i++) {
      if (i >= plans && value !== -Infinity) break;
      const plan =
        i < count ? at(this.#plans.lines, i) : at(this.#reserve.lines, i - count);
      const left = depth - plan.depth;
      const immediate = plan.depth === 1;
      const refuted = work.canWin(plan.position, left, true);
      if (!refuted && !searchReplies(plan)) break;
      if (refuted || at(this.#replies.lines, 0).score > MAX_NONTERMINAL_SCORE) {
        rejected++;
        if (immediate && plan.move === work.fallback) fallbackLoses = true;
        continue;
      }
      if (immediate && fallbackLoses) alternative = plan;
      let score = Infinity;
      for (let j = 0; j < this.#replies.size; j++) {
        const reply = at(this.#replies.lines, j);
        // Only a win in the original turn is a proof. A later win depends on the sampled replies.
        let follow = 85_000;
        const remaining = left - reply.depth;
        if (!work.canWin(reply.position, remaining)) {
          if (
            !this.#turn(reply.position, remaining, followWidth, 1, this.#follow, work)
          )
            break candidates;
          follow = Math.min(follow, at(this.#follow.lines, 0).score);
        }
        score = Math.min(
          score,
          Math.round((9 * plan.score - 21 * reply.score + 20 * follow) / 50),
        );
        if (score <= value) break;
      }
      if (score > value) {
        best = plan;
        value = score;
      }
    }
    if (rejected === total) {
      const steps = MONS_MOVES_PER_TURN - root.monsMoves;
      for (const pass of ["walk", "threat"] as const) {
        if (pass === "walk" && (!root.actionsUsed || steps < 1 || steps > 3)) continue;
        const breadth = pass === "walk" ? width : 4;
        if (!this.#turn(root, depth, breadth, 1, this.#plans, work, pass)) continue;
        const defense = at(this.#plans.lines, 0);
        if (
          defense.score > MAX_NONTERMINAL_SCORE ||
          (searchReplies(defense) &&
            at(this.#replies.lines, 0).score <= MAX_NONTERMINAL_SCORE)
        ) {
          alternative = defense;
          break;
        }
      }
    }
    if (value === -Infinity) {
      if (!alternative) return;
      best = alternative;
      value = best.score;
    }
    return { move: best.move, score: value, depth: best.depth };
  }

  #turn(
    root: FastPosition,
    depth: number,
    width: number,
    limit: number,
    completed: Beam,
    work: Work,
    defend?: "walk" | "threat",
  ): boolean {
    this.beginPass();
    const steps = MONS_MOVES_PER_TURN - root.monsMoves;
    const reserve = completed === this.#plans ? this.#reserve : undefined;
    let current = this.#first;
    let next = this.#second;
    current.size = 0;
    current.add(root, 0, 0, 0, 1);
    completed.size = 0;
    const child = this.#child;
    for (let ply = 1; ply <= depth && current.size; ply++) {
      next.size = 0;
      for (let i = 0; i < current.size; i++) {
        const parent = at(current.lines, i);
        const count = generateMoves(parent.position, this.#moves, this.#keys);
        if (defend === "walk" && ply > steps) {
          this.#moves.subarray(0, count).sort(nearestManaFirst);
        }
        for (let j = 0; j < count; j++) {
          const move = i32(this.#moves, j);
          if (
            defend === "walk" &&
            moveType(move) !== (ply <= steps ? MOVE_MON : MOVE_MANA)
          )
            continue;
          if (!work.spend()) return false;
          const first = parent.move || move;
          child.copyFrom(parent.position);
          const winner = applyFastMove(child, move);
          if (winner === FAST_MOVE_UNREPRESENTABLE) {
            this.unsupported = true;
            return false;
          }
          if (winner === root.active) {
            completed.add(child, first, WIN_VALUE - ply + 1, ply, limit);
            return true;
          }
          const scalar = scalarIndex(child);
          const lo = stateKeyLo(child, scalar);
          const hi = stateKeyHi(child, scalar);
          if (
            (!defend || (defend === "walk" && child.active === root.active)) &&
            this.repeated(lo, hi)
          )
            continue;
          if (defend === "walk" && child.active === root.active) {
            const priority = walkPriority(root, parent.position, move, first);
            next.add(child, first, priority, ply, ply === 1 ? MAX_MOVES : width);
            continue;
          }
          if (defend === "threat") {
            const priority = defensePriority(root, child);
            if (priority === -Infinity) continue;
            if (child.active === root.active) {
              next.add(child, first, priority, ply, width);
              continue;
            }
          }
          if (defend && work.canWin(child, depth - ply, true)) continue;
          if (!work.spend()) return false;
          const centrality =
            angelCentrality(child, child.active) -
            angelCentrality(child, child.active ^ 1);
          const weight = 1_900 - 400 * Math.max(child.whiteScore, child.blackScore);
          const estimate = work.evaluate(child, lo, hi) + weight * centrality;
          const score = Math.max(
            -MAX_NONTERMINAL_SCORE,
            Math.min(MAX_NONTERMINAL_SCORE, estimate),
          );
          const spacing = ply > 1 && limit > 1 ? this.#spacing : 0;
          if (child.active === root.active) next.add(child, first, score, ply, width);
          else {
            if (ply === 1 && reserve) limit = Math.max(limit, count);
            completed.add(child, first, -score, ply, limit, spacing, reserve);
            if (defend) return true;
          }
        }
      }
      const previous = current;
      current = next;
      next = previous;
    }
    return completed.size > 0;
  }
}
