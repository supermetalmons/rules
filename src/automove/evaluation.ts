import { BOARD_CELLS, BOARD_SIZE } from "../engine/board/geometry.js";
import {
  ACTIONS_PER_TURN,
  MONS_MOVES_PER_TURN,
  TARGET_SCORE,
} from "../engine/board/config.js";
import {
  BOMB_TARGETS,
  CENTER_ROW_DISTANCE,
  CONS_BOMB,
  DEMON_TARGETS,
  KIND_ANGEL,
  KIND_DEMON,
  KIND_DRAINER,
  KIND_MYSTIC,
  KIND_SPIRIT,
  MANA_SUPER,
  COLOR_COUNT,
  MON_KIND_COUNT,
  MYSTIC_TARGETS,
  NEAREST_POOL,
  NEIGHBORS,
  OCC_MANA,
  OCC_MON,
  OWN_POOL_DISTANCE,
  POOL_DISTANCE,
  POOL_INDICES,
  SPIRIT_TARGETS,
  SQ_MON_BASE,
  SQ_SUPERMANA_BASE,
  SUPERMANA_BASE_INDEX,
  cellConsumable,
  cellCooldown,
  cellMana,
  cellMonColor,
  cellOccupancy,
  chebyshev,
  damagingAttackCanComplete,
  i32,
  manaScoreValue,
  midpoint,
  monId,
  squareIsRegularForMovement,
  u16,
  u8,
} from "./board.js";
import { summarizeMana, type ManaCache } from "./mana-evaluation.js";
import { allocateWorkspace } from "./allocation.js";
import {
  awakeAngelGuards,
  canUseAction,
  emptyAfterSpiritMoves,
  hasMovableFreeRegularMana,
  manaMoveAllowed,
  sameSquares,
  walkDistance,
  type FastPosition,
} from "./state.js";
import {
  THREAT_BUCKETS,
  THREAT_BUCKET_EXPOSED,
  THREAT_BUCKET_FEW,
  THREAT_BUCKET_SPARE,
  THREAT_SPARE_MOVES,
  THREAT_WALK_STRIDE,
  RACE_LATE_NEED,
  RACE_MAX_TURNS,
  RACE_SPAN,
  SCORE_SHAPE_STRIDE,
  UNREACHABLE_DISTANCE,
  LEARNED_PRO_RESIDUAL_SCALE,
  type EvalTables,
} from "./evaluation-weights.js";

export const WIN_VALUE = 1_000_000;

function learnedProResidual(position: FastPosition, numerators: Int16Array): number {
  const leading = Math.max(position.whiteScore, position.blackScore);
  let offset = Math.min(leading, TARGET_SCORE - 1) * MON_KIND_COUNT * BOARD_CELLS;
  let sum = 0;
  for (let id = 0; id < MON_KIND_COUNT * COLOR_COUNT; id += COLOR_COUNT) {
    const white = i32(position.monLocations, id);
    const black = i32(position.monLocations, id + 1);
    if (white >= 0) sum += numerators[offset + white] ?? 0;
    if (black >= 0) sum -= numerators[offset + BOARD_CELLS - 1 - black] ?? 0;
    offset += BOARD_CELLS;
  }
  return sum * LEARNED_PRO_RESIDUAL_SCALE;
}

type AttackTables = ReturnType<typeof buildAttackTables>;
const ATTACK_TABLES = new WeakMap<object, AttackTables>();
let lastAttackSquares: ArrayLike<number> | undefined;
let lastAttackTables: AttackTables | undefined;

function buildAttackTables(squares: ArrayLike<number>) {
  const mysticSteps = new Uint8Array(BOARD_CELLS * BOARD_CELLS).fill(
    UNREACHABLE_DISTANCE,
  );
  const demonStarts = new Int32Array(BOARD_CELLS);
  const demonCounts = new Int32Array(BOARD_CELLS);
  const origins: number[] = [];
  const betweens: number[] = [];
  for (let at = 0; at < BOARD_CELLS; at += 1) {
    const mysticStart = i32(MYSTIC_TARGETS.starts, at);
    const mysticCount = i32(MYSTIC_TARGETS.counts, at);
    for (let index = 0; index < BOARD_CELLS; index += 1) {
      let best = UNREACHABLE_DISTANCE;
      for (let offset = 0; offset < mysticCount; offset += 1) {
        const origin = i32(MYSTIC_TARGETS.list, mysticStart + offset);
        if (u8(squares, origin) >= SQ_MON_BASE) continue;
        const steps = chebyshev(index, origin);
        if (steps < best) best = steps;
      }
      mysticSteps[at * BOARD_CELLS + index] = best;
    }
    demonStarts[at] = origins.length;
    const demonStart = i32(DEMON_TARGETS.starts, at);
    const demonCount = i32(DEMON_TARGETS.counts, at);
    for (let offset = 0; offset < demonCount; offset += 1) {
      const origin = i32(DEMON_TARGETS.list, demonStart + offset);
      if (u8(squares, origin) >= SQ_MON_BASE) continue;
      const between = midpoint(at, origin);
      const betweenSquare = u8(squares, between);
      if (betweenSquare === SQ_SUPERMANA_BASE || betweenSquare >= SQ_MON_BASE) {
        continue;
      }
      origins.push(origin);
      betweens.push(between);
    }
    demonCounts[at] = origins.length - i32(demonStarts, at);
  }
  return {
    mysticSteps,
    demonStarts,
    demonCounts,
    demonOrigins: new Int32Array(origins),
    demonBetween: new Int32Array(betweens),
  };
}

function attackTablesFor(squares: ArrayLike<number>): AttackTables {
  if (squares === lastAttackSquares && lastAttackTables) return lastAttackTables;
  let tables = ATTACK_TABLES.get(squares);
  if (!tables) {
    // Each selection copies the immutable layout.
    tables =
      lastAttackTables && sameSquares(lastAttackSquares, squares)
        ? lastAttackTables
        : allocateWorkspace(() => buildAttackTables(squares));
    ATTACK_TABLES.set(squares, tables);
  }
  lastAttackSquares = squares;
  lastAttackTables = tables;
  return tables;
}

function shortestDelivery(position: FastPosition, drainer: number, color?: number) {
  let best = BOARD_SIZE;
  for (let i = 0; i < position.manaCount; i++) {
    const at = i32(position.manaIndices, i);
    if (color === undefined || cellMana(u16(position.cells, at)) === color + 1)
      best = Math.min(best, chebyshev(at, drainer) + u8(POOL_DISTANCE, at));
  }
  return best;
}

function guardBlockerPriority(
  root: FastPosition,
  child: FastPosition,
  drainer: number,
  steps: number,
): number {
  const angel = i32(child.monLocations, monId(KIND_ANGEL, root.active));
  if (angel < 0 || cellCooldown(u16(child.cells, angel))) return -Infinity;
  const pool = u8(NEAREST_POOL, drainer);
  const trip = u8(POOL_DISTANCE, drainer);
  let walk = Infinity;
  for (let id = root.active; id < child.monLocations.length; id += COLOR_COUNT) {
    const blocker = i32(child.monLocations, id);
    if (
      blocker < 0 ||
      blocker === angel ||
      blocker !== root.monLocations[id] ||
      cellCooldown(u16(child.cells, blocker)) ||
      chebyshev(drainer, blocker) + chebyshev(blocker, pool) !== trip
    )
      continue;
    walk = Math.min(walk, chebyshev(angel, blocker) - 1);
  }
  return walk <= Math.max(0, steps) ? -walk : -Infinity;
}

export function defensePriority(root: FastPosition, child: FastPosition): number {
  const enemy = root.active ^ 1;
  const steps = child.active === enemy ? -1 : MONS_MOVES_PER_TURN - child.monsMoves;
  let priority = -Infinity;
  const drainer = i32(root.monLocations, monId(KIND_DRAINER, enemy));
  const drainerCell = u16(root.cells, drainer);
  const cooldown = cellCooldown(drainerCell);
  let direct = false;
  const spirit = i32(child.monLocations, monId(KIND_SPIRIT, root.active));
  const canPush = spiritActions(child, root.active, spirit);
  if (drainer >= 0 && cooldown <= 1 && !cellMana(drainerCell)) {
    const carrier = i32(child.monLocations, monId(KIND_DRAINER, root.active));
    const canIntercept =
      cooldown === 1 && carrier >= 0 && !cellCooldown(u16(child.cells, carrier));
    const enemySpirit = i32(root.monLocations, monId(KIND_SPIRIT, enemy));
    const pushes =
      spiritActions(root, enemy, enemySpirit) && 1 + i32(root.potions, enemy);
    for (let i = 0; i < root.manaCount; i++) {
      const at = i32(root.manaIndices, i);
      if (cellMana(u16(root.cells, at)) !== enemy + 1) continue;
      const pool = u8(POOL_DISTANCE, at);
      const walk = chebyshev(drainer, at) + pool;
      const setup = pushes ? Math.abs(chebyshev(enemySpirit, at) - 2) : 0;
      if (
        pool > 2 &&
        walk > MONS_MOVES_PER_TURN &&
        walk + setup > MONS_MOVES_PER_TURN + 2 * pushes
      )
        continue;
      const distance = canIntercept ? chebyshev(carrier, at) : Infinity;
      if (distance === 0) return MONS_MOVES_PER_TURN + 1;
      if (distance <= steps) priority = Math.max(priority, 2 - distance);
      if (walk > MONS_MOVES_PER_TURN) continue;
      direct = cooldown === 0 && u8(POOL_DISTANCE, drainer) > 0;
      if (!child.cells[at])
        return shortestDelivery(child, drainer, enemy) - (direct ? BOARD_SIZE : 0);
      if (canPush) {
        const approach = Math.abs(chebyshev(spirit, at) - 2);
        if (approach <= steps)
          priority = Math.max(priority, -MONS_MOVES_PER_TURN - 1 - approach);
      }
    }
  }
  for (const kind of [KIND_SPIRIT, KIND_DRAINER]) {
    const id = monId(kind, enemy);
    const from = i32(root.monLocations, id);
    if (from < 0 || cellCooldown(u16(root.cells, from))) continue;
    const at = i32(child.monLocations, id);
    const mana = cellMana(u16(root.cells, from));
    const empty = kind === KIND_DRAINER && !mana;
    if (cellCooldown(u16(child.cells, at)))
      return MONS_MOVES_PER_TURN + (direct && kind === KIND_SPIRIT ? 2 : 1);
    const score = enemy === 0 ? root.whiteScore : root.blackScore;
    if (mana && score + manaScoreValue(mana, enemy) >= TARGET_SCORE) {
      let open = BOARD_SIZE;
      for (const pool of POOL_INDICES) {
        const cell = u16(child.cells, pool);
        if (!cell || cellMonColor(cell) === enemy)
          open = Math.min(open, chebyshev(at, pool));
      }
      const walk = canPush
        ? Math.abs(chebyshev(spirit, at) - 2)
        : MONS_MOVES_PER_TURN + 1;
      if (at !== from || open > u8(POOL_DISTANCE, from) || walk <= steps) {
        priority = Math.max(
          priority,
          open * MONS_MOVES_PER_TURN - (at === from ? walk : 0),
        );
      } else if (priority === -Infinity) {
        priority = guardBlockerPriority(root, child, at, steps);
      }
    }
    if (steps < 0) continue;
    const guarded = awakeAngelGuards(child, enemy, at);
    const distance = estimatedAttackSteps(child, at, enemy, guarded, true);
    if (distance > steps) continue;
    const distant = empty && shortestDelivery(root, from) > MONS_MOVES_PER_TURN + 2;
    priority = Math.max(priority, -distance - (distant ? 2 : 0));
  }
  return priority;
}

function estimatedAttackSteps(
  position: FastPosition,
  at: number,
  ownerColor: number,
  guarded: boolean,
  requireOpen = false,
): number {
  const cells = position.cells;
  if (!damagingAttackCanComplete(cells[at] ?? 0)) {
    return UNREACHABLE_DISTANCE;
  }
  const enemy = ownerColor ^ 1;
  const actionAvailable = enemy !== position.active || canUseAction(position);
  const lastStep =
    enemy === position.active ? MONS_MOVES_PER_TURN - position.monsMoves : -1;
  let best = UNREACHABLE_DISTANCE;
  const attackTables = attackTablesFor(position.squares);

  for (let kind = 0, id = enemy; kind < MON_KIND_COUNT; kind += 1, id += COLOR_COUNT) {
    const index = position.monLocations[id] ?? -1;
    if (index < 0) continue;
    const cell = cells[index] ?? 0;
    if (cellOccupancy(cell) !== OCC_MON) continue;
    const bomb = cellConsumable(cell) === CONS_BOMB;
    if (!bomb) {
      if (!actionAvailable || guarded) continue;
      if (kind !== KIND_MYSTIC && kind !== KIND_DEMON) continue;
      if (cellCooldown(cell) !== 0 || cellMana(cell) !== 0) continue;
      if (cellConsumable(cell) !== 0) continue;
    }
    if (bomb || kind === KIND_MYSTIC) {
      const steps = bomb
        ? Math.max(0, chebyshev(index, at) - 3)
        : u8(attackTables.mysticSteps, at * BOARD_CELLS + index);
      if (steps === 0) return 0;
      if (steps >= best) continue;
      const origins = bomb ? BOMB_TARGETS : MYSTIC_TARGETS;
      const walk =
        requireOpen || steps === lastStep
          ? attackWalk(position, index, at, lastStep, origins, requireOpen)
          : steps;
      if (walk < best) best = walk;
      continue;
    }
    const targetStart = attackTables.demonStarts[at] ?? 0;
    const targetCount = attackTables.demonCounts[at] ?? 0;
    for (let offset = 0; offset < targetCount; offset += 1) {
      const between = attackTables.demonBetween[targetStart + offset] ?? 0;
      if (between !== index && cells[between] !== 0) continue;
      const origin = i32(attackTables.demonOrigins, targetStart + offset);
      const steps = chebyshev(index, origin);
      if (steps === 0) return 0;
      if (steps >= best) continue;
      if (requireOpen && cells[origin]) continue;
      if (steps === lastStep && !hasMovableFreeRegularMana(position, index, origin)) {
        continue;
      }
      best = steps;
    }
  }
  return best;
}

function attackWalk(
  position: FastPosition,
  from: number,
  to: number,
  steps: number,
  table: typeof MYSTIC_TARGETS,
  requireOpen = false,
): number {
  let best = UNREACHABLE_DISTANCE;
  const start = i32(table.starts, to);
  const end = start + i32(table.counts, to);
  for (let i = start; i < end; i++) {
    const at = i32(table.list, i);
    if (requireOpen && position.cells[at]) continue;
    const walk = chebyshev(from, at);
    if (walk > steps || walk >= best) continue;
    if (!squareIsRegularForMovement(u8(position.squares, at))) continue;
    if (walk < steps || hasMovableFreeRegularMana(position, from, at)) best = walk;
  }
  return best;
}

export function spiritApproachTarget(position: FastPosition, spirit: number): number {
  if (position.manaMoves !== 0 || !canUseAction(position)) return -1;
  const steps = MONS_MOVES_PER_TURN - position.monsMoves;
  let target = -1;
  let best = 0;
  for (let i = 0; i < position.manaCount; i += 1) {
    const index = i32(position.manaIndices, i);
    const distance = u8(POOL_DISTANCE, index);
    if (distance !== 1 && distance !== 2) continue;
    const mana = cellMana(position.cells[index] ?? 0);
    if (distance === 2 && mana !== position.active + 1) continue;
    const walk = Math.abs(chebyshev(spirit, index) - 2);
    if (walk > steps) continue;
    if (
      walk === steps &&
      attackWalk(position, spirit, index, steps, SPIRIT_TARGETS) > steps
    )
      continue;
    const priority =
      manaScoreValue(mana, position.active) * (MONS_MOVES_PER_TURN + 1) - walk;
    if (priority > best) {
      best = priority;
      target = index;
    }
  }
  return target;
}

// Masks index the original mana slots. Only an assist needs a landing square.
function spiritPlan(
  position: FastPosition,
  spirit: number,
  from: number,
  steps: number,
  actions: number,
  steals: number,
  assists: number,
  pushed = 0,
  landing = -1,
  lastStepMayEndTurn = position.monsMoves + steps === MONS_MOVES_PER_TURN,
): number {
  let best = 0;
  let ceiling = 0;
  for (let bits = steals; bits && ceiling < actions * 2; bits &= bits - 1) ceiling += 2;
  if (assists && ceiling < actions * 2) ceiling += 1;

  for (let targets = steals | assists; targets; targets &= targets - 1) {
    const bit = targets & -targets;
    const target = i32(position.manaIndices, 31 - Math.clz32(bit));
    if (chebyshev(from, target) > steps + 2) continue;
    const steal = (steals & bit) !== 0;
    const pool = u8(NEAREST_POOL, target);
    if (pool !== spirit && !manaMoveAllowed(position, pool)) continue;
    if (steal && cellCooldown(position.cells[pool] ?? 0) !== 0) continue;
    const nextSteals = steals & ~bit;
    const nextAssists = steal ? assists : 0;
    const choices = steal ? 1 : i32(NEIGHBORS.counts, pool);
    const start = i32(SPIRIT_TARGETS.starts, target);
    const end = start + i32(SPIRIT_TARGETS.counts, target);
    for (let i = start; i < end; i += 1) {
      const origin = i32(SPIRIT_TARGETS.list, i);
      if (
        origin === pool ||
        origin === landing ||
        chebyshev(from, origin) > steps ||
        !emptyAfterSpiritMoves(position, origin, spirit, pushed) ||
        !squareIsRegularForMovement(position.squares[origin] ?? 0)
      ) {
        continue;
      }
      const walk = walkDistance(position, from, origin, steps, spirit, pushed, landing);
      if (walk > steps) continue;
      if (
        steal &&
        lastStepMayEndTurn &&
        landing < 0 &&
        walk > 0 &&
        walk === steps &&
        !hasMovableFreeRegularMana(position, spirit, origin, pushed)
      ) {
        continue;
      }
      for (let j = 0; j < choices; j += 1) {
        let via = landing;
        if (!steal) {
          via = i32(NEIGHBORS.list, i32(NEIGHBORS.starts, pool) + j);
          if (
            chebyshev(via, target) !== 1 ||
            !emptyAfterSpiritMoves(position, via, spirit, pushed)
          ) {
            continue;
          }
        }
        let points = steal ? 2 : 1;
        if (actions > 1 && (nextSteals || nextAssists)) {
          points += spiritPlan(
            position,
            spirit,
            origin,
            steps - walk,
            actions - 1,
            nextSteals,
            nextAssists,
            pushed | bit,
            via,
            lastStepMayEndTurn,
          );
        }
        if (points > best) best = points;
        if (best === ceiling) return best;
      }
    }
  }
  return best;
}

export function spiritActions(
  position: FastPosition,
  color: number,
  spirit: number,
  extraPotions = 0,
): number {
  const active = color === position.active;
  if (spirit < 0) return 0;
  const cell = position.cells[spirit] ?? 0;
  if (
    cellCooldown(cell) > (active ? 0 : 1) ||
    cellConsumable(cell) !== 0 ||
    cellMana(cell) !== 0 ||
    (active && (position.manaMoves !== 0 || position.firstTurn))
  ) {
    return 0;
  }
  if (!active) return 1;
  const potions = i32(position.potions, color) + extraPotions;
  return ACTIONS_PER_TURN - position.actionsUsed + potions;
}

export function spiritPoints(
  position: FastPosition,
  color: number,
  steals: number,
  assists: number,
  steps = MONS_MOVES_PER_TURN - (color === position.active ? position.monsMoves : 0),
): number {
  if (steals === 0 && assists === 0) return 0;
  const spirit = position.monLocations[KIND_SPIRIT * COLOR_COUNT + color] ?? -1;
  const actions = spiritActions(position, color, spirit);
  if (actions === 0) return 0;
  // One assist plus two-point steals can reach the target even from zero.
  const limit = Math.min(actions, Math.ceil((TARGET_SCORE + 1) / 2));
  return spiritPlan(position, spirit, spirit, steps, limit, steals, assists);
}

export function evaluateWithTables(
  position: FastPosition,
  tables: EvalTables,
  winsNextTurnThreat = 0,
  manaCache?: ManaCache,
): number {
  const weights = tables.weights;
  const { cells, squares, monLocations, manaIndices, potions } = position;
  let value =
    (position.whiteScore - position.blackScore) * weights.scoreUnit +
    (tables.scoreShape[
      position.whiteScore * SCORE_SHAPE_STRIDE + position.blackScore
    ] ?? 0) +
    ((potions[0] ?? 0) - (potions[1] ?? 0)) * weights.potion;

  const drainerWhite = i32(monLocations, monId(KIND_DRAINER, 0));
  const drainerBlack = i32(monLocations, monId(KIND_DRAINER, 1));
  const readyWhite = cellCooldown(u16(cells, drainerWhite)) ? -1 : drainerWhite;
  const readyBlack = cellCooldown(u16(cells, drainerBlack)) ? -1 : drainerBlack;
  const remaining = MONS_MOVES_PER_TURN - position.monsMoves;
  const inactive = position.active ^ 1;
  const inactiveScore = inactive === 0 ? position.whiteScore : position.blackScore;
  const windowTracking = winsNextTurnThreat !== 0 && inactiveScore + 3 >= TARGET_SCORE;
  const needWhite = TARGET_SCORE - position.whiteScore;
  const needBlack = TARGET_SCORE - position.blackScore;
  let tripTurnsWhite = RACE_MAX_TURNS;
  let tripTurnsBlack = RACE_MAX_TURNS;
  let carrierPoints = 0;
  const summary =
    manaCache === undefined
      ? summarizeMana(position, tables, readyWhite, readyBlack)
      : manaCache.get(position, tables, readyWhite, readyBlack);
  value += summary.value;
  const { manaStepTurnsWhite, manaStepTurnsBlack } = summary;
  const steals = inactive === 0 ? summary.adjacentWhite : summary.adjacentBlack;
  const activeAssists = inactive === 0 ? summary.assistsBlack : summary.assistsWhite;
  const inactiveAssists = inactive === 0 ? summary.assistsWhite : summary.assistsBlack;
  if (steals || activeAssists || inactiveAssists) {
    const points = spiritPoints(position, position.active, steals, activeAssists);
    const reply = spiritPoints(position, inactive, 0, inactiveAssists);
    value +=
      (position.active === 0 ? 1 : -1) *
      ((points >> 1) * weights.spiritManaSteal +
        ((points & 1) - reply) * weights.spiritManaAssist);
  }
  if (manaStepTurnsWhite <= 2 && needWhite <= 1) value += weights.manaStepWinThreat;
  if (manaStepTurnsBlack <= 2 && needBlack <= 1) value -= weights.manaStepWinThreat;

  for (let color = 0; color < COLOR_COUNT; color += 1) {
    const sign = color === 0 ? 1 : -1;
    const enemy = color ^ 1;
    for (let kind = 0; kind < MON_KIND_COUNT; kind++) {
      const index = i32(monLocations, monId(kind, color));
      if (index < 0) continue;
      const cell = cells[index] ?? 0;
      if (cellOccupancy(cell) !== OCC_MON) continue;
      const cooldown = cellCooldown(cell);
      if (cooldown !== 0) {
        value -=
          sign *
          ((kind === KIND_DRAINER ? weights.faintDrainer : weights.faintMon) +
            weights.faintCooldownStep * cooldown);
      }
      const square = squares[index] ?? 0;
      if (cooldown === 0 && square < SQ_MON_BASE) {
        value += sign * weights.activeMon;
      }

      const carriedMana = cellMana(cell);
      if (carriedMana !== 0) {
        const points = manaScoreValue(carriedMana, color);
        const poolDistance = POOL_DISTANCE[index] ?? 0;
        value +=
          sign *
          ((tables.carrierCloseToPool[poolDistance] ?? 0) +
            points * weights.carrierPointBonus);
        if (carriedMana === MANA_SUPER) value += sign * weights.supermanaCarrier;
        if (color === position.active && poolDistance <= remaining) {
          value += sign * weights.carrierScoresThisTurn * points;
        } else if (color !== position.active && poolDistance <= MONS_MOVES_PER_TURN) {
          value += sign * weights.carrierScoresNextTurn * points;
          if (points > carrierPoints) carrierPoints = points;
        }
        const ownScore = color === 0 ? position.whiteScore : position.blackScore;
        if (points >= TARGET_SCORE - ownScore) {
          value += sign * weights.winningCarrier;
        }
      } else if (cellConsumable(cell) === CONS_BOMB) {
        value += sign * weights.bomb;
      }

      if (cooldown !== 0) continue;

      if (kind === KIND_DRAINER) {
        let plan = 0;
        const minMana =
          color === 0 ? summary.nearestManaWhite : summary.nearestManaBlack;
        const onePointTrip =
          color === 0 ? summary.onePointPickupWhite : summary.onePointPickupBlack;
        const twoPointTrip =
          color === 0 ? summary.twoPointPickupWhite : summary.twoPointPickupBlack;
        const empty = !carriedMana && !cellConsumable(cell);
        const tripBudget = color === position.active ? remaining : MONS_MOVES_PER_TURN;
        const guarded = awakeAngelGuards(position, color, index);
        let tripTable =
          carriedMana !== 0 &&
          manaScoreValue(carriedMana, color) === 2 &&
          (color === position.active || guarded)
            ? tables.drainerTripTwoPoint
            : tables.drainerTrip;
        let tripSteps = carriedMana
          ? u8(POOL_DISTANCE, index)
          : empty
            ? onePointTrip
            : UNREACHABLE_DISTANCE;
        if (
          empty &&
          twoPointTrip < UNREACHABLE_DISTANCE &&
          (onePointTrip >= UNREACHABLE_DISTANCE ||
            i32(tables.drainerTripTwoPoint, Math.max(0, twoPointTrip - tripBudget)) -
              i32(tables.tripStep, twoPointTrip) >
              i32(tables.drainerTrip, Math.max(0, onePointTrip - tripBudget)) -
                i32(tables.tripStep, onePointTrip))
        ) {
          tripTable = tables.drainerTripTwoPoint;
          tripSteps = twoPointTrip;
        }
        plan -= tables.tripStep[tripSteps] ?? 0;
        const tripExcess = Math.max(0, tripSteps - tripBudget);
        const tripTurns = 1 + Math.ceil(tripExcess / MONS_MOVES_PER_TURN);
        if (color === 0) tripTurnsWhite = Math.min(tripTurnsWhite, tripTurns);
        else tripTurnsBlack = Math.min(tripTurnsBlack, tripTurns);
        plan += tripTable[tripExcess] ?? 0;
        plan += tables.drainerCloseToMana[minMana] ?? 0;
        plan +=
          tables.drainerCloseToOwnPool[
            OWN_POOL_DISTANCE[color * BOARD_CELLS + index] ?? 0
          ] ?? 0;
        plan +=
          tables.drainerCloseToSupermana[chebyshev(index, SUPERMANA_BASE_INDEX)] ?? 0;
        if (
          empty &&
          color === position.active &&
          Math.min(onePointTrip, twoPointTrip) <= remaining
        ) {
          plan += weights.drainerPickupScoresThisTurn;
        }
        value += sign * plan;
        const threatSteps = estimatedAttackSteps(position, index, color, guarded);
        const carrying = carriedMana !== 0;
        const bucket =
          color !== position.active || remaining === 0
            ? THREAT_BUCKET_EXPOSED
            : remaining >= THREAT_SPARE_MOVES
              ? THREAT_BUCKET_SPARE
              : THREAT_BUCKET_FEW;
        const row = (carrying ? THREAT_BUCKETS : 0) + bucket;
        if (threatSteps === 0) {
          value -= sign * (tables.threatImmediate[row] ?? 0);
        } else if (
          threatSteps <= (color === position.active ? MONS_MOVES_PER_TURN : remaining)
        ) {
          value -=
            sign * (tables.threatWalk[row * THREAT_WALK_STRIDE + threatSteps] ?? 0);
        }
        if (guarded) {
          value += sign * weights.angelGuardingDrainer;
        }
      } else if (kind === KIND_ANGEL) {
        const own = color === 0 ? drainerWhite : drainerBlack;
        if (own >= 0) {
          value += sign * (tables.angelCloseToDrainer[chebyshev(index, own)] ?? 0);
        }
      } else if (kind === KIND_SPIRIT) {
        let nearestEnemy = UNREACHABLE_DISTANCE;
        for (let id = enemy; id < monLocations.length; id += COLOR_COUNT) {
          const enemyIndex = monLocations[id] ?? 0;
          if (enemyIndex < 0) continue;
          const enemyCell = cells[enemyIndex] ?? 0;
          if (cellCooldown(enemyCell) !== 0) continue;
          const distance = chebyshev(index, enemyIndex);
          if (distance < nearestEnemy) nearestEnemy = distance;
        }
        value += sign * (tables.spiritCloseToEnemy[nearestEnemy] ?? 0);
        if (square >= SQ_MON_BASE) value -= sign * weights.spiritOnOwnBase;
      } else {
        value += sign * (tables.monCloseToCenter[CENTER_ROW_DISTANCE[index] ?? 0] ?? 0);
        const enemyDrainer = enemy === 0 ? readyWhite : readyBlack;
        if (enemyDrainer >= 0) {
          value +=
            sign *
            (tables.attackerCloseToEnemyDrainer[chebyshev(index, enemyDrainer)] ?? 0);
        }
      }
    }
  }

  // The lead in tempo decides a race that is nearly over; earlier it is one plan among many.
  if (weights.raceHalfTurn !== 0 && Math.min(needWhite, needBlack) <= RACE_LATE_NEED) {
    // A side that has already spent its free mana step this turn needs one more turn to
    // deliver by that channel.
    const stepUsed = position.manaMoves > 0 ? 1 : 0;
    const stepWhite = manaStepTurnsWhite + (position.active === 0 ? stepUsed : 0);
    const stepBlack = manaStepTurnsBlack + (position.active === 1 ? stepUsed : 0);
    const tauWhite = Math.min(tripTurnsWhite, stepWhite);
    const tauBlack = Math.min(tripTurnsBlack, stepBlack);
    // Half-turns: the side to move starts its count now, the other side one half-turn later.
    const half =
      tauBlack * 2 +
      (position.active === 1 ? 0 : 1) -
      (tauWhite * 2 + (position.active === 0 ? 0 : 1));
    const clamped = Math.max(-RACE_SPAN, Math.min(RACE_SPAN, half));
    value += tables.race[clamped + RACE_SPAN] ?? 0;
  }

  if (windowTracking) {
    const inactiveDrainer = inactive === 0 ? drainerWhite : drainerBlack;
    let pickupNext = false;
    if (inactiveDrainer >= 0) {
      const cell = cells[inactiveDrainer] ?? 0;
      pickupNext =
        cellCooldown(cell) <= 1 && cellMana(cell) === 0 && cellConsumable(cell) === 0;
    }
    let pickupPoints = 0;
    let pickupBestAdjacentOwn = false;
    let manaMoveCount = 0;
    for (let slot = 0; slot < position.manaCount; slot += 1) {
      const index = manaIndices[slot] ?? 0;
      const cell = cells[index] ?? 0;
      if (cellOccupancy(cell) !== OCC_MANA) continue;
      const mana = cellMana(cell);
      const scoreDistance = POOL_DISTANCE[index] ?? 0;
      const canScore =
        mana === inactive + 1 &&
        scoreDistance === 1 &&
        manaMoveAllowed(position, u8(NEAREST_POOL, index));
      if (canScore) manaMoveCount += 1;
      if (
        pickupNext &&
        chebyshev(inactiveDrainer, index) + scoreDistance <= MONS_MOVES_PER_TURN
      ) {
        const points = manaScoreValue(mana, inactive);
        if (points > pickupPoints) {
          pickupPoints = points;
          pickupBestAdjacentOwn = canScore;
        } else if (points === pickupPoints && !canScore) {
          pickupBestAdjacentOwn = false;
        }
      }
    }
    const inactiveSign = inactive === 0 ? 1 : -1;
    const spareManaMove = manaMoveCount > Number(pickupBestAdjacentOwn);
    const window = Math.max(
      pickupPoints + Number(spareManaMove),
      carrierPoints + Number(manaMoveCount > 0),
    );
    if (window > 0 && inactiveScore + window >= TARGET_SCORE) {
      value += inactiveSign * winsNextTurnThreat;
    }
  }

  if (tables.learnedPro !== undefined) {
    value += learnedProResidual(position, tables.learnedPro);
  }

  return value;
}
