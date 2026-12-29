import {
  ACTIONS_PER_TURN,
  MANA_MOVES_PER_TURN,
  MONS_MOVES_PER_TURN,
  TARGET_SCORE,
} from "../engine/board/config.js";
import { BOARD_CENTER_INDEX, BOARD_SIZE } from "../engine/board/geometry.js";
import { allocateWorkspace } from "./allocation.js";
import {
  CONS_BOMB,
  CONS_BOTH,
  COLOR_COUNT,
  KIND_ANGEL,
  KIND_DEMON,
  KIND_DRAINER,
  KIND_SPIRIT,
  MANA_SUPER,
  NEAREST_POOL,
  POOL_DISTANCE,
  SUPERMANA_BASE_INDEX,
  at,
  cellConsumable,
  cellCooldown,
  cellMana,
  cellMonColor,
  chebyshev,
  i32,
  makeConsumableCell,
  monId,
  u16,
  u8,
} from "./board.js";
import { WIN_VALUE, defensePriority, estimatedAttackSteps } from "./evaluation.js";
import { generateMoves, MAX_MOVES } from "./moves.js";
import { MAX_NONTERMINAL_SCORE as SCORE_LIMIT, MAX_PLY } from "./search-tuning.js";
import {
  applyFastMove,
  awakeAngelGuards,
  FAST_MOVE_UNREPRESENTABLE,
  FastPosition,
  manaMoveAllowed,
  MOVE_MANA,
  MOVE_MON,
  moveFrom,
  moveTo,
  moveType,
  pickupDistance,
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

function resourceLead(p: FastPosition, items: boolean, handoff: boolean) {
  const { active, cells, potions, monLocations } = p;
  const potion = handoff ? 7_800 : 8_300;
  let lead = potion * (i32(potions, active) - i32(potions, active ^ 1));
  if (!items) return lead;
  const bomb = handoff ? 5_250 : 4_100;
  for (let id = 0; id < monLocations.length; id++) {
    if (cellConsumable(u16(cells, i32(monLocations, id))) === CONS_BOMB)
      lead += (id & 1) === active ? bomb : -bomb;
  }
  const token = makeConsumableCell(CONS_BOTH);
  const step = handoff ? 900 : 1_300;
  for (let i = cells.indexOf(token); i >= 0; i = cells.indexOf(token, i + 1))
    lead += step * (pickupDistance(p, active ^ 1, i) - pickupDistance(p, active, i));
  return lead;
}

const MANA_PROGRESS = [0, 3_350, 1_400, 1_200, 320, -180];
const DEVELOPMENT = [400, 0, 980, 806, 380];

const homeRank = (index: number) => Math.trunc(index / BOARD_SIZE) - BOARD_CENTER_INDEX;

function bothDrainersPresent({ monLocations }: FastPosition): boolean {
  const white = monId(KIND_DRAINER, 0);
  const black = monId(KIND_DRAINER, 1);
  return i32(monLocations, white) >= 0 && i32(monLocations, black) >= 0;
}

function setupValue(p: FastPosition, color: number): number {
  const drainer = i32(p.monLocations, monId(KIND_DRAINER, color));
  const cell = u16(p.cells, drainer);
  const mana = cellMana(cell);
  const home = color === 0 ? 1 : -1;
  let value = (color === 0 ? p.whiteScore : p.blackScore) * 7_700;
  let own = 12;
  let other = 12;
  for (let i = 0; i < p.manaCount; i++) {
    const index = i32(p.manaIndices, i);
    const distance = u8(POOL_DISTANCE, index);
    const trip = chebyshev(drainer, index) + distance;
    if (cellMana(u16(p.cells, index)) !== color + 1) {
      other = Math.min(other, trip);
      continue;
    }
    own = Math.min(own, trip);
    value += i32(MANA_PROGRESS, distance) + 760 * home * homeRank(index);
    const pool = u8(NEAREST_POOL, index);
    const blocked = distance <= 2 && !manaMoveAllowed(p, pool);
    if (blocked && cellMonColor(u16(p.cells, pool)) !== color) value -= 2_800;
  }
  if (cellCooldown(cell) <= 1 && !cellConsumable(cell))
    value += (12 - own) * 360 + (12 - other) * 1_200;
  if (mana) value += mana === color + 1 ? 2_800 : 4_280;
  for (let id = color; id < p.monLocations.length; id += COLOR_COUNT) {
    const index = i32(p.monLocations, id);
    if (index < 0) continue;
    const kind = Math.trunc(id / COLOR_COUNT);
    const distance = chebyshev(index, SUPERMANA_BASE_INDEX);
    value += i32(DEVELOPMENT, kind) * (BOARD_CENTER_INDEX - distance);
    if (kind === KIND_DEMON) value -= 200 * home * homeRank(index);
  }
  return value;
}

const ATTACK_TARGETS = [KIND_ANGEL, KIND_SPIRIT, KIND_DRAINER];

function attackSetup(position: FastPosition): number {
  const { active, monLocations, cells, actionsUsed, potions } = position;
  const enemy = active ^ 1;
  const remaining = MONS_MOVES_PER_TURN - position.monsMoves;
  let best = 0;
  let guardSteps = Infinity;
  for (const kind of ATTACK_TARGETS) {
    const at = i32(monLocations, monId(kind, enemy));
    if (at < 0 || cellCooldown(u16(cells, at))) continue;
    const guarded = awakeAngelGuards(position, enemy, at);
    const loaded = kind === KIND_DRAINER && cellMana(u16(cells, at));
    const chain = guarded && loaded && i32(potions, active) > actionsUsed;
    let steps = estimatedAttackSteps(position, at, enemy, guarded, true);
    if (kind === KIND_ANGEL) guardSteps = steps;
    if (chain && guardSteps < steps) {
      const exposed = estimatedAttackSteps(position, at, enemy, false, true);
      steps = Math.min(steps, Math.max(exposed, guardSteps));
    }
    if (steps > remaining) continue;
    let priority = 3;
    if (kind === KIND_ANGEL) priority = angelCentrality(position, enemy);
    if (kind === KIND_DRAINER) priority = loaded ? 10 : 5;
    best = Math.max(best, priority * (MONS_MOVES_PER_TURN + 1 - steps));
  }
  return 160 * best + (actionsUsed ? 0 : 2_000);
}

function nearestManaFirst(a: number, b: number): number {
  return u8(POOL_DISTANCE, moveFrom(a)) - u8(POOL_DISTANCE, moveFrom(b));
}

class Line {
  readonly position = new FastPosition();
  move = 0;
  score = 0;
  depth = 0;
  priority = 0;
}

function selection({ move, depth, score }: Line, value = score) {
  return { move, score: value, depth };
}

class Beam {
  readonly lines: Line[] = [];
  size = 0;

  constructor(private readonly groupByMove = false) {}

  candidates(reserve: Beam, diversify: boolean): Line[] {
    const plans = this.lines.slice(0, this.size);
    for (let i = 0; i < reserve.size; i++) plans.push(at(reserve.lines, i));
    if (!diversify) return plans;
    const penalty = new Map<number, number>();
    for (const plan of plans) {
      const cost = penalty.get(plan.move) ?? 0;
      plan.priority = plan.score - cost;
      penalty.set(plan.move, cost + 1_800);
    }
    return plans.sort((a, b) => b.priority - a.priority);
  }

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

const WALK_FIRST = ["walk", "threat"] as const;
const THREAT_FIRST = ["threat", "walk"] as const;
const SEEN_SIZE = 16_384;
const STANDARD = {
  fast: { width: 26, plans: 20, replyWidth: 6, replies: 2, followWidth: 4 },
  normal: { width: 68, plans: 44, replyWidth: 14, replies: 2, followWidth: 7 },
  pro: { width: 188, plans: 92, replyWidth: 52, replies: 3, followWidth: 22 },
};
const SETUP = {
  fast: { width: 32, plans: 32, replyWidth: 6, replies: 1, followWidth: 5 },
  normal: { width: 72, plans: 50, replyWidth: 18, replies: 1, followWidth: 10 },
  pro: { width: 198, plans: 98, replyWidth: 58, replies: 2, followWidth: 27 },
};

export const isFastSearch = (nodes: number) => nodes < 100_000;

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
  readonly #legal = new Int32Array(MAX_MOVES);
  readonly #replyLine = new Int32Array(MAX_PLY + 1);
  readonly #trial = new FastPosition();
  readonly #child = new FastPosition();
  readonly #seen = new Int32Array(SEEN_SIZE * 3);
  #generation = 0;
  #spacing = 0;
  #valueSetup = false;
  #replySpacing = 0;
  #setupShare = 0;
  #replyEnd = 0;
  #blockReply = false;
  #stepsOnly = false;
  unsupported = false;

  beginPass(): void {
    if (++this.#generation > 0x7fff_ffff) {
      this.#seen.fill(0);
      this.#generation = 1;
    }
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

  rememberReply(line: Int32Array, end: number): void {
    this.#replyLine.set(line);
    this.#replyEnd = end;
  }

  #refuted(position: FastPosition, depth: number, ply: number, work: Work): boolean {
    if (ply > 1 && this.#replyEnd && this.#replyEnd <= depth + 1) {
      const trial = this.#trial;
      trial.copyFrom(position);
      for (let i = 1; i < this.#replyEnd; i++) {
        if (!work.spend()) return false;
        const move = i32(this.#replyLine, i);
        const count = generateMoves(trial, this.#legal);
        const index = this.#legal.indexOf(move);
        if (index < 0 || index >= count) break;
        const result = applyFastMove(trial, move);
        if (result === position.active) return true;
        if (result === FAST_MOVE_UNREPRESENTABLE) this.unsupported = true;
        if (this.unsupported || trial.active !== position.active) break;
      }
    }
    return work.canWin(position, depth, true);
  }

  select(root: FastPosition, depth: number, nodes: number, work: Work) {
    this.unsupported = false;
    this.#replyEnd = 0;
    const { whiteScore, blackScore, monLocations, cells, active } = root;
    const enemy = active ^ 1;
    const drainer = i32(monLocations, monId(KIND_DRAINER, active));
    const foe = i32(monLocations, monId(KIND_DRAINER, enemy));
    const ally = u16(cells, drainer);
    const rival = u16(cells, foe);
    const loaded = cellMana(rival);
    const recovering = cellCooldown(ally) && cellCooldown(rival);
    const distance = foe < 0 ? Infinity : u8(POOL_DISTANCE, foe);
    const race = Math.min(whiteScore, blackScore) + 2 >= TARGET_SCORE;
    const urgent =
      race &&
      distance <= 2 &&
      (cellCooldown(ally) || (loaded && i32(root.potions, active)));
    const opening = whiteScore + blackScore < TARGET_SCORE - 2;
    const ready =
      !root.actionsUsed && Math.max(whiteScore, blackScore) < TARGET_SCORE - 1;
    this.#valueSetup =
      (opening || ready) && !urgent && (!recovering || root.monsMoves >= 2);
    const mode = isFastSearch(nodes) ? "fast" : nodes < 500_000 ? "normal" : "pro";
    const prepare = this.#valueSetup && !root.firstTurn && bothDrainersPresent(root);
    const profiles = prepare ? SETUP : STANDARD;
    const { width, plans, replyWidth, replies, followWidth } = profiles[mode];
    this.#blockReply = mode !== "fast" || !root.actionsUsed;
    this.#setupShare = mode === "fast" ? 0.45 : mode === "pro" ? 0.35 : 0;
    this.#replySpacing = prepare ? 45 : 0;
    this.#spacing = mode === "pro" ? 52 : 160;
    this.#reserve.size = 0;
    if (!this.#turn(root, depth, width, width, this.#plans, work)) return;
    let best = at(this.#plans.lines, 0);
    if (best.score > SCORE_LIMIT) return selection(best);

    let value = -Infinity;
    let fallbackLoses = false;
    let alternative: Line | undefined;
    const getPlans = () => this.#plans.candidates(this.#reserve, this.#valueSetup);
    const choices = allocateWorkspace(getPlans);
    const searchReplies = ({ position, depth: used }: Line) =>
      this.#turn(position, depth - used, replyWidth, replies, this.#replies, work);
    let rejected = 0;
    candidates: for (let i = 0; i < choices.length; i++) {
      if (i >= plans && value !== -Infinity) break;
      const plan = at(choices, i);
      const left = depth - plan.depth;
      const immediate = plan.depth === 1;
      const refuted = this.#refuted(plan.position, left, plan.depth, work);
      if (!refuted && !searchReplies(plan)) break;
      if (refuted || at(this.#replies.lines, 0).score > SCORE_LIMIT) {
        rejected++;
        if (immediate && plan.move === work.fallback) fallbackLoses = true;
        continue;
      }
      if (immediate && fallbackLoses) alternative = plan;
      let score = Infinity;
      for (let j = 0; j < this.#replies.size; j++) {
        const { position, score: reply, depth: used } = at(this.#replies.lines, j);
        // Only a win in the original turn is a proof. A later win depends on the sampled replies.
        let follow = this.#valueSetup ? 50_000 : 85_000;
        const remaining = left - used;
        if (!work.canWin(position, remaining)) {
          if (!this.#turn(position, remaining, followWidth, 1, this.#follow, work))
            break candidates;
          follow = Math.min(follow, at(this.#follow.lines, 0).score);
        }
        const estimate = (9 * plan.score - 21 * reply + 20 * follow) / 50;
        score = Math.min(score, Math.round(estimate));
        if (score <= value) break;
      }
      if (score > value) {
        best = plan;
        value = score;
      }
    }
    if (rejected === choices.length) {
      const order = root.actionsUsed ? WALK_FIRST : THREAT_FIRST;
      const steps = MONS_MOVES_PER_TURN - root.monsMoves;
      const spirit = i32(monLocations, monId(KIND_SPIRIT, active));
      const opponent = enemy ? blackScore : whiteScore;
      const fastAction = mode === "fast" && !root.actionsUsed;
      const threatWidth = fastAction && distance === 1 && loaded ? 8 : 4;
      const hint = work.fallback;
      let defenseWidth = steps > 2 ? 96 : 256;
      if (!steps && root.actionsUsed) defenseWidth = 0;
      else if (mode === "normal") defenseWidth = 512;
      else if (mode === "pro")
        defenseWidth = root.actionsUsed || steps >= 4 ? 768 : 256;
      else if (root.actionsUsed && steps > 2) defenseWidth = steps === 3 ? width : 0;
      else if (fastAction && steps > 1) {
        if (!u8(POOL_DISTANCE, drainer) || (!root.monsMoves && !recovering))
          defenseWidth = 0;
        else if (steps === 4 && !cellCooldown(ally) && !cellMana(ally)) {
          const range = chebyshev(spirit, foe);
          const trip = distance > 2 && distance <= steps;
          const guard = loaded && trip && awakeAngelGuards(root, enemy, foe);
          const threat = guard ? range <= steps : cellCooldown(rival) && range < steps;
          const contest =
            range === 2 ? loaded !== MANA_SUPER : chebyshev(drainer, foe) >= steps;
          const awake = spirit >= 0 && !cellCooldown(u16(cells, spirit));
          if (threat && awake && contest) defenseWidth = 8;
        }
      }
      const singleAction = !i32(root.potions, enemy);
      if (fastAction && hint && singleAction && opponent + 2 === TARGET_SCORE) {
        const boost = moveTo(hint) === drainer && cellMana(ally);
        if (moveFrom(hint) === spirit && (boost || (distance === 1 && !loaded)))
          this.#blockReply = false;
      }
      this.#stepsOnly = mode === "fast" && root.actionsUsed > 0;
      for (const pass of order) {
        if (pass === "walk" && !defenseWidth) continue;
        const breadth = pass === "walk" ? defenseWidth : threatWidth;
        if (!this.#turn(root, depth, breadth, 1, this.#plans, work, pass)) continue;
        const defense = at(this.#plans.lines, 0);
        if (defense.score <= SCORE_LIMIT) {
          if (!searchReplies(defense) || at(this.#replies.lines, 0).score > SCORE_LIMIT)
            continue;
        }
        alternative = defense;
        break;
      }
    }
    if (value === -Infinity) return alternative && selection(alternative);
    return selection(best, value);
  }

  #walkPriority(root: FastPosition, parent: FastPosition, move: number, first: number) {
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
      if (this.#blockReply) {
        for (let i = 1; i < this.#replyEnd; i++) {
          const reply = i32(this.#replyLine, i);
          if (to === moveFrom(reply)) priority += 16;
          if (to === moveTo(reply)) priority += 10;
        }
      }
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
    const walking = defend === "walk";
    const steps = Math.max(1, MONS_MOVES_PER_TURN - root.monsMoves);
    const reserve = completed === this.#plans ? this.#reserve : undefined;
    const diversify = reserve && this.#valueSetup;
    const drainer = i32(root.monLocations, monId(KIND_DRAINER, root.active));
    const scoreToDate = root.active === 0 ? root.whiteScore : root.blackScore;
    const carrying = scoreToDate >= 2 && cellMana(u16(root.cells, drainer));
    let partialSpacing = this.#replySpacing;
    if (reserve) partialSpacing = diversify && !carrying ? 45 : 0;
    const items = this.#valueSetup && root.cells.some(cellConsumable);
    let current = this.#first;
    current.size = 0;
    current.add(root, 0, 0, 0, 1);
    completed.size = 0;
    const child = this.#child;
    for (let ply = 1; ply <= depth && current.size; ply++) {
      const next = current === this.#first ? this.#second : this.#first;
      const moveKind = ply <= steps ? MOVE_MON : MOVE_MANA;
      next.size = 0;
      for (let i = 0; i < current.size; i++) {
        const parent = at(current.lines, i);
        const count = generateMoves(parent.position, this.#moves);
        if (walking && ply > steps)
          this.#moves.subarray(0, count).sort(nearestManaFirst);
        for (let j = 0; j < count; j++) {
          const move = i32(this.#moves, j);
          if (walking && this.#stepsOnly && moveType(move) !== moveKind) continue;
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
          const sameTurn = child.active === root.active;
          if ((!defend || (walking && sameTurn)) && this.repeated(lo, hi)) continue;
          if (walking && sameTurn) {
            const priority = this.#walkPriority(root, parent.position, move, first);
            next.add(child, first, priority, ply, ply === 1 ? MAX_MOVES : width);
            continue;
          }
          if (defend === "threat") {
            const priority = defensePriority(root, child);
            if (priority === -Infinity) continue;
            if (sameTurn) {
              next.add(child, first, priority, ply, width);
              continue;
            }
          }
          if (defend && this.#refuted(child, depth - ply, ply, work)) continue;
          if (!work.spend()) return false;
          const share = sameTurn ? this.#setupShare : 1;
          const strategic = this.#valueSetup && share > 0 && bothDrainersPresent(child);
          const { active, actionsUsed, potions } = child;
          const centrality =
            angelCentrality(child, active) - angelCentrality(child, active ^ 1);
          let weight = 1_900 - 400 * Math.max(child.whiteScore, child.blackScore);
          let estimate = work.evaluate(child, lo, hi);
          if (strategic) {
            const lead = setupValue(child, active) - setupValue(child, active ^ 1);
            const plan = Math.round(estimate * 0.44) + lead;
            estimate = Math.round(estimate + (plan - estimate) * share);
            weight *= sameTurn ? 1 - 0.8 * share : 0.2;
          }
          estimate += weight * centrality;
          if (this.#valueSetup) {
            estimate += resourceLead(child, items, strategic && !sameTurn);
            if (sameTurn && (items || !actionsUsed || potions[active]))
              estimate += attackSetup(child);
          }
          const score = Math.max(-SCORE_LIMIT, Math.min(SCORE_LIMIT, estimate));
          const spacing = ply > 1 && limit > 1 ? (diversify ? 240 : this.#spacing) : 0;
          if (sameTurn) {
            const gap = reserve && ply === 1 ? 0 : partialSpacing;
            next.add(child, first, score, ply, width, gap);
          } else {
            if (ply === 1 && reserve) limit = Math.max(limit, count);
            completed.add(child, first, -score, ply, limit, spacing, reserve);
            if (defend) return true;
          }
        }
      }
      current = next;
    }
    return completed.size > 0;
  }
}
