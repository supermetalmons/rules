import { canMoveManaForCounts, canMoveMonForCounts } from "../engine/rules/legality.js";
import { MONS_MOVES_PER_TURN, TARGET_SCORE } from "../engine/board/config.js";
import { spiritActions, spiritApproachTarget, spiritPoints } from "./evaluation.js";
import {
  BOMB_TARGETS,
  CONS_BOMB,
  CONS_BOTH,
  POOL_DISTANCE,
  manaScoreValue,
  squareIsPool,
  DEMON_TARGETS,
  KIND_DEMON,
  KIND_DRAINER,
  KIND_MYSTIC,
  KIND_SPIRIT,
  MANA_SUPER,
  MON_KIND_COUNT,
  MYSTIC_TARGETS,
  NEAREST_POOL,
  NEIGHBORS,
  OCC_CONS,
  OCC_MANA,
  OCC_MON,
  SPIRIT_TARGETS,
  SQ_MON_BASE,
  SQ_SUPERMANA_BASE,
  SUPERMANA_BASE_INDEX,
  cellConsumable,
  cellCooldown,
  cellMana,
  cellMonColor,
  cellMonKind,
  cellOccupancy,
  chebyshev,
  damagingAttackCanComplete,
  hasCarry,
  i32,
  makeManaCell,
  midpoint,
  monBaseSquare,
  monId,
  squareIsRegularForMovement,
  u16,
  u8,
} from "./board.js";
import {
  AUX_NONE,
  MOD_BOMB,
  MOD_IGNORED_STEP,
  MOD_NONE,
  MOD_POTION,
  MOVE_BOMB,
  MOVE_DEMON,
  MOVE_MANA,
  MOVE_MON,
  MOVE_MYSTIC,
  MOVE_SPIRIT,
  awakeAngelGuards,
  canUseAction,
  encodeMove,
  hasMovableFreeRegularMana,
  manaMoveAllowed,
  manaStartsAllowed,
  moveAux,
  moveFrom,
  moveTo,
  moveType,
  type FastPosition,
} from "./state.js";

// Fixed supported workspace; overflow rejects the packed state instead of truncating.
export const MAX_MOVES = 704;

const RAW_START_OPTION_FLAG = 0x4000_0000;
export const TACTICAL_THRESHOLD = 1 << 15;
export const SCORE_KEY = 1 << 21;

const encodeGeneratedMoves = (count: number, raw: boolean) =>
  raw ? count | RAW_START_OPTION_FLAG : count;
const generatedMoveCount = (result: number) => result & ~RAW_START_OPTION_FLAG;
const hadStartOption = (result: number) => result >= RAW_START_OPTION_FLAG;

export function isEnemyAwakeMon(cell: number, active: number): boolean {
  return (
    cellOccupancy(cell) === OCC_MON &&
    cellMonColor(cell) !== active &&
    cellCooldown(cell) === 0
  );
}

function damagingAttackKey(target: number): number {
  let key = 1 << 17;
  if (cellMana(target) !== 0) key += 1 << 20;
  if (cellMonKind(target) === KIND_DRAINER) key += 1 << 19;
  return key;
}

function spiritDestinationOptionCount(
  position: FastPosition,
  target: number,
  destinationIndex: number,
): 0 | 1 | 2 {
  const destination = u16(position.cells, destinationIndex);
  const square = u8(position.squares, destinationIndex);
  const targetOccupancy = cellOccupancy(target);
  const targetIsMon = targetOccupancy === OCC_MON;
  const targetMana = cellMana(target);
  const targetConsumable = cellConsumable(target);
  const destinationOccupancy = cellOccupancy(destination);
  let options: 1 | 2 = 1;
  if (destinationOccupancy === OCC_MON) {
    if (targetIsMon) return 0;
    const carrying = hasCarry(destination);
    if (targetOccupancy === OCC_MANA) {
      if (
        carrying ||
        cellMonKind(destination) !== KIND_DRAINER ||
        cellCooldown(destination)
      )
        return 0;
    } else {
      if (targetConsumable !== CONS_BOTH) return 0;
      if (!carrying) options = 2;
    }
  } else if (destinationOccupancy === OCC_MANA) {
    if (
      !targetIsMon ||
      cellMonKind(target) !== KIND_DRAINER ||
      cellCooldown(target) ||
      targetConsumable
    )
      return 0;
  } else if (destinationOccupancy === OCC_CONS) {
    if (cellConsumable(destination) !== CONS_BOTH || !targetIsMon) return 0;
    if (!targetMana && !targetConsumable) options = 2;
  }

  if (square >= SQ_MON_BASE) {
    if (!targetIsMon || targetMana || targetConsumable) return 0;
    if (square !== monBaseSquare(cellMonKind(target), cellMonColor(target))) return 0;
  } else if (square === SQ_SUPERMANA_BASE && targetMana !== MANA_SUPER) {
    if (!targetIsMon || cellMonKind(target) !== KIND_DRAINER) return 0;
    const destinationHasSupermana =
      destinationOccupancy === OCC_MANA && cellMana(destination) === MANA_SUPER;
    if (!destinationHasSupermana && (targetMana || destination)) return 0;
  }

  return options;
}

function addMove(
  moves: Int32Array,
  keys: Int32Array,
  count: number,
  move: number,
  key: number,
  chooseItem = false,
): number {
  if (chooseItem) {
    keys[count] = key;
    moves[count++] = move | (MOD_BOMB << 24);
    move |= MOD_POTION << 24;
  }
  keys[count] = key;
  moves[count] = move;
  return count + 1;
}

function generateMonMoves(
  position: FastPosition,
  from: number,
  cell: number,
  out: Int32Array,
  start: number,
  keys: Int32Array,
  rankSpirit: boolean,
): number {
  let count = start;
  let hadRawStartOption = false;
  const { active, cells, squares } = position;
  const kind = cellMonKind(cell);
  const mana = cellMana(cell);
  const loaded = hasCarry(cell);
  const drainer = kind === KIND_DRAINER;
  const canPickUp = loaded ? mana !== 0 : drainer;
  const aim =
    !loaded && kind === KIND_SPIRIT && rankSpirit
      ? spiritApproachTarget(position, from)
      : -1;
  const walk = aim < 0 ? 0 : Math.abs(chebyshev(from, aim) - 2);
  const distance = u8(POOL_DISTANCE, from);
  const first = i32(NEIGHBORS.starts, from);
  const end = first + i32(NEIGHBORS.counts, from);
  for (let i = first; i < end; i++) {
    const to = i32(NEIGHBORS.list, i);
    const target = u16(cells, to);
    const occupancy = cellOccupancy(target);
    if (occupancy === OCC_MON || (occupancy === OCC_MANA && !canPickUp)) continue;
    const square = u8(squares, to);
    if (loaded) {
      if (
        !target &&
        !squareIsRegularForMovement(square) &&
        (square !== SQ_SUPERMANA_BASE || mana !== MANA_SUPER)
      )
        continue;
    } else if (square >= SQ_MON_BASE) {
      if (square !== monBaseSquare(kind, active)) continue;
    } else if (square === SQ_SUPERMANA_BASE) {
      if (!drainer || (target !== 0 && target !== makeManaCell(MANA_SUPER))) continue;
    }
    hadRawStartOption = true;
    let key = drainer ? 1024 : 0;
    if (mana) {
      key = (distance - u8(POOL_DISTANCE, to)) * 2048 + 4096;
      if (squareIsPool(square))
        key += SCORE_KEY + manaScoreValue(mana, active) * (1 << 18);
    }
    if (occupancy === OCC_MANA) {
      key += (1 << 16) + manaScoreValue(cellMana(target), active) * 512;
    } else if (occupancy === OCC_CONS) {
      if (cellConsumable(target) !== CONS_BOTH) continue;
      key += 1 << 14;
    } else if (
      walk > 0 &&
      Math.abs(chebyshev(to, aim) - 2) < walk &&
      (position.monsMoves + 1 < MONS_MOVES_PER_TURN ||
        hasMovableFreeRegularMana(position, from, to))
    ) {
      key = 3_200;
    }
    const move = encodeMove(MOVE_MON, from, to, AUX_NONE, MOD_NONE);
    count = addMove(out, keys, count, move, key, !loaded && occupancy === OCC_CONS);
  }
  return encodeGeneratedMoves(count, hadRawStartOption);
}

function generateRangedAttacks(
  position: FastPosition,
  from: number,
  out: Int32Array,
  start: number,
  keys: Int32Array,
  type: typeof MOVE_MYSTIC | typeof MOVE_BOMB,
): number {
  const active = position.active;
  let count = start;
  let hadRawStartOption = false;
  const targets = type === MOVE_MYSTIC ? MYSTIC_TARGETS : BOMB_TARGETS;
  const targetStart = i32(targets.starts, from);
  const targetCount = i32(targets.counts, from);
  for (let offset = 0; offset < targetCount; offset += 1) {
    const to = i32(targets.list, targetStart + offset);
    const target = u16(position.cells, to);
    if (!isEnemyAwakeMon(target, active)) continue;
    if (type === MOVE_MYSTIC && awakeAngelGuards(position, active ^ 1, to)) continue;
    hadRawStartOption = true;
    if (!damagingAttackCanComplete(target)) continue;
    const move = encodeMove(type, from, to, AUX_NONE, MOD_NONE);
    count = addMove(out, keys, count, move, damagingAttackKey(target));
  }
  return encodeGeneratedMoves(count, hadRawStartOption);
}

function generateDemonMoves(
  position: FastPosition,
  from: number,
  out: Int32Array,
  start: number,
  keys: Int32Array,
): number {
  const active = position.active;
  let count = start;
  let hadRawStartOption = false;
  const targetStart = i32(DEMON_TARGETS.starts, from);
  const targetCount = i32(DEMON_TARGETS.counts, from);
  for (let offset = 0; offset < targetCount; offset += 1) {
    const to = i32(DEMON_TARGETS.list, targetStart + offset);
    const target = u16(position.cells, to);
    if (!isEnemyAwakeMon(target, active)) continue;
    if (awakeAngelGuards(position, active ^ 1, to)) continue;
    const between = midpoint(from, to);
    if (u16(position.cells, between) !== 0) continue;
    if (!squareIsRegularForMovement(u8(position.squares, between))) continue;
    hadRawStartOption = true;
    if (!damagingAttackCanComplete(target)) continue;
    const key = damagingAttackKey(target);
    const targetSquare = u8(position.squares, to);
    const targetMana = cellMana(target);
    const attackerFaints = cellConsumable(target) === CONS_BOMB;
    const requiresStep =
      !attackerFaints &&
      ((targetMana !== 0 && targetMana !== MANA_SUPER) ||
        !squareIsRegularForMovement(targetSquare));

    const before = count;
    const stepStart = i32(NEIGHBORS.starts, to);
    const stepCount = requiresStep ? i32(NEIGHBORS.counts, to) : 0;
    for (let stepOffset = 0; stepOffset < stepCount; stepOffset += 1) {
      const step = i32(NEIGHBORS.list, stepStart + stepOffset);
      const stepCell = u16(position.cells, step);
      if (stepCell && cellOccupancy(stepCell) !== OCC_CONS) continue;
      const square = u8(position.squares, step);
      if (
        !squareIsRegularForMovement(square) &&
        square !== monBaseSquare(KIND_DEMON, active)
      )
        continue;
      const choose = cellConsumable(stepCell) === CONS_BOTH;
      const modifier = stepCell && !choose ? MOD_IGNORED_STEP : MOD_NONE;
      const move = encodeMove(MOVE_DEMON, from, to, step, modifier);
      count = addMove(out, keys, count, move, key, choose);
    }
    if (count === before) {
      const move = encodeMove(MOVE_DEMON, from, to, AUX_NONE, MOD_NONE);
      count = addMove(out, keys, count, move, key);
    }
  }
  return encodeGeneratedMoves(count, hadRawStartOption);
}

// A spirit push earns the tactical exemption from reduction and pruning only when it does
// something a quiet mon step cannot: carry a mana-bearing item toward a pool, or hand mana to
// an own awake drainer. Sideways and outward pushes are the bulk of the tactical class.
function generateSpiritMoves(
  position: FastPosition,
  from: number,
  out: Int32Array,
  start: number,
  keys: Int32Array,
  rankSpirit: boolean,
): number {
  let count = start;
  let hadRawStartOption = false;
  const active = position.active;
  const targetStart = i32(SPIRIT_TARGETS.starts, from);
  const targetCount = i32(SPIRIT_TARGETS.counts, from);
  for (let offset = 0; offset < targetCount; offset += 1) {
    const to = i32(SPIRIT_TARGETS.list, targetStart + offset);
    const target = u16(position.cells, to);
    if (target === 0) continue;
    if (cellOccupancy(target) === OCC_MON && cellCooldown(target) !== 0) {
      continue;
    }
    hadRawStartOption = true;
    const targetManaForKey = cellMana(target);
    const targetIsLooseMana = rankSpirit && cellOccupancy(target) === OCC_MANA;
    const targetPoolDistance = u8(POOL_DISTANCE, to);
    const manaKeyBonus =
      SCORE_KEY + manaScoreValue(targetManaForKey, active) * (1 << 18);
    const destinationStart = i32(NEIGHBORS.starts, to);
    const destinationCount = i32(NEIGHBORS.counts, to);
    for (let index = 0; index < destinationCount; index += 1) {
      const destination = i32(NEIGHBORS.list, destinationStart + index);
      const optionCount = spiritDestinationOptionCount(position, target, destination);
      if (optionCount === 0) continue;
      let key = 0;
      if (targetManaForKey !== 0 && squareIsPool(u8(position.squares, destination))) {
        key += (1 << 13) + manaKeyBonus;
      } else if (
        targetIsLooseMana &&
        advancesMana(position, destination, targetPoolDistance, active)
      ) {
        key += (1 << 13) + TACTICAL_THRESHOLD;
      }
      const move = encodeMove(MOVE_SPIRIT, from, to, destination, MOD_NONE);
      count = addMove(out, keys, count, move, key, optionCount === 2);
    }
  }
  return encodeGeneratedMoves(count, hadRawStartOption);
}

function advancesMana(
  position: FastPosition,
  destination: number,
  fromPoolDistance: number,
  active: number,
): boolean {
  if (u8(POOL_DISTANCE, destination) < fromPoolDistance) return true;
  const cell = u16(position.cells, destination);
  return (
    cellOccupancy(cell) === OCC_MON &&
    cellMonKind(cell) === KIND_DRAINER &&
    cellMonColor(cell) === active &&
    cellCooldown(cell) === 0
  );
}

function generateManaMoves(
  position: FastPosition,
  from: number,
  out: Int32Array,
  start: number,
  keys: Int32Array,
  scoringOnly: boolean,
): number {
  if (scoringOnly && u8(POOL_DISTANCE, from) !== 1) return start;
  let count = start;
  const neighborStart = i32(NEIGHBORS.starts, from);
  const neighborCount = i32(NEIGHBORS.counts, from);
  for (let offset = 0; offset < neighborCount; offset += 1) {
    const to = i32(NEIGHBORS.list, neighborStart + offset);
    const square = u8(position.squares, to);
    const scoring = squareIsPool(square);
    if (scoringOnly && !scoring) continue;
    if (!manaMoveAllowed(position, to)) continue;
    const move = encodeMove(MOVE_MANA, from, to, AUX_NONE, MOD_NONE);
    count = addMove(out, keys, count, move, scoring ? SCORE_KEY + (1 << 18) : 16);
  }
  return count;
}

const FALLBACK_KEYS = new Int32Array(MAX_MOVES);

export function generateMoves(
  position: FastPosition,
  out: Int32Array,
  orderKeys?: Int32Array,
  ordering: "tactical" | "pool" = "tactical",
): number {
  const keys = orderKeys ?? FALLBACK_KEYS;
  const rankSpirit = !!orderKeys && ordering === "tactical";
  const active = position.active;
  const canMove = canMoveMonForCounts(position.monsMoves);
  const actionAvailable = canUseAction(position);
  let count = 0;
  let rawMonStartCount = 0;

  for (let kind = 0; kind < MON_KIND_COUNT; kind += 1) {
    const from = i32(position.monLocations, monId(kind, active));
    if (from < 0) continue;
    const cell = u16(position.cells, from);
    if (cellOccupancy(cell) !== OCC_MON) continue;
    let hasRawStartOption = false;
    const carriedConsumable = cellConsumable(cell);
    const carriesItem = hasCarry(cell);
    if (!carriesItem && cellCooldown(cell) !== 0) continue;

    if (canMove) {
      const result = generateMonMoves(
        position,
        from,
        cell,
        out,
        count,
        keys,
        rankSpirit,
      );
      count = generatedMoveCount(result);
      hasRawStartOption ||= hadStartOption(result);
    }

    let actions = count;
    if (carriedConsumable === CONS_BOMB) {
      actions = generateRangedAttacks(position, from, out, count, keys, MOVE_BOMB);
    } else if (
      !carriesItem &&
      actionAvailable &&
      u8(position.squares, from) < SQ_MON_BASE
    ) {
      if (kind === KIND_MYSTIC) {
        actions = generateRangedAttacks(position, from, out, count, keys, MOVE_MYSTIC);
      } else if (kind === KIND_DEMON) {
        actions = generateDemonMoves(position, from, out, count, keys);
      } else if (kind === KIND_SPIRIT) {
        actions = generateSpiritMoves(position, from, out, count, keys, rankSpirit);
      }
    }
    count = generatedMoveCount(actions);
    if (hasRawStartOption || hadStartOption(actions)) rawMonStartCount += 1;
  }

  const allMana = manaStartsAllowed(position, rawMonStartCount);
  if (
    allMana ||
    (i32(position.freeMana, active) !== 0 &&
      canMoveManaForCounts(position.firstTurn, position.manaMoves) &&
      (active === 0 ? position.whiteScore : position.blackScore) + 1 >= TARGET_SCORE)
  ) {
    const wanted = active + 1;
    for (let slot = 0; slot < position.manaCount; slot += 1) {
      const index = i32(position.manaIndices, slot);
      const cell = u16(position.cells, index);
      if (cellOccupancy(cell) !== OCC_MANA) continue;
      if (cellMana(cell) !== wanted) continue;
      count = generateManaMoves(position, index, out, count, keys, !allMana);
    }
  }

  if (count > out.length) {
    throw new RangeError(
      `fast move buffer capacity exceeded: generated ${count} moves for ${out.length} slots`,
    );
  }
  return count;
}

export function generateFinishes(
  position: FastPosition,
  out: Int32Array,
  keys: Int32Array,
  monLimit?: number,
): number {
  const active = position.active;
  const need =
    TARGET_SCORE - (active === 0 ? position.whiteScore : position.blackScore);
  const steps = (monLimit ?? MONS_MOVES_PER_TURN) - position.monsMoves;
  const drainer = i32(position.monLocations, monId(KIND_DRAINER, active));
  const spirit = i32(position.monLocations, monId(KIND_SPIRIT, active));
  const setups = monLimit === undefined;
  const pushes = spiritActions(position, active, spirit);
  const actions = setups ? pushes : 0;
  const carry = drainer < 0 ? 0 : cellMana(u16(position.cells, drainer));
  const carriedPoints =
    carry !== 0 && u8(POOL_DISTANCE, drainer) <= steps + actions
      ? manaScoreValue(carry, active)
      : 0;
  let delivery = carriedPoints;
  let relay = -1;
  let availablePoints = delivery;
  let step = 0;
  let steals = 0;
  let assists = 0;
  let target = -1;
  let push = 0;
  const enemy = i32(position.monLocations, monId(KIND_DRAINER, active ^ 1));
  const targets = position.manaCount + (actions > 0 && enemy >= 0 ? 1 : 0);
  for (let i = 0; i < targets; i += 1) {
    const loose = i < position.manaCount;
    const index = loose ? i32(position.manaIndices, i) : enemy;
    const mana = cellMana(u16(position.cells, index));
    if (mana === 0) continue;
    const own = mana === active + 1;
    const points = manaScoreValue(mana, active);
    const distance = u8(POOL_DISTANCE, index);
    const canPush =
      pushes > 0 &&
      distance <= (setups ? actions : 1) + (own && loose ? 1 : 0) &&
      chebyshev(spirit, index) <= steps + 2;
    const canStep =
      loose &&
      own &&
      distance === 1 &&
      canMoveManaForCounts(position.firstTurn, position.manaMoves) &&
      manaMoveAllowed(position, u8(NEAREST_POOL, index));
    const canDeliver =
      loose &&
      drainer >= 0 &&
      chebyshev(drainer, index) + distance <= steps + 2 * actions;
    if (!canPush && !canStep && !canDeliver) continue;
    availablePoints += points;
    if (canDeliver) {
      if (distance === steps && chebyshev(drainer, index) === 1) relay = index;
      const roundTrip =
        carriedPoints &&
        need > 2 &&
        u8(POOL_DISTANCE, drainer) + 2 * distance <= steps &&
        u8(NEAREST_POOL, drainer) === u8(NEAREST_POOL, index);
      delivery = Math.max(delivery, points + (roundTrip ? carriedPoints : 0));
    }
    if (canStep) step = 1;
    if (canPush && setups && points > push) {
      target = index;
      push = points;
    }
    if (!loose) continue;
    if (own && distance === 2) assists |= 1 << i;
    if (!own && distance === 1) steals |= 1 << i;
  }
  if (availablePoints < need) return 0;
  const plan = spiritPoints(position, active, steals, step ? 0 : assists, steps);
  push = Math.max(push, plan);
  if (delivery + push + step < need) return 0;
  const spareSteps = drainer >= 0 && steps > u8(POOL_DISTANCE, drainer);
  const seekPickup = actions && need === 1 && !carry && target < 0 && spareSteps;
  const canBoost =
    actions &&
    carry &&
    u8(position.squares, spirit) < SQ_MON_BASE &&
    (actions === 1 || target < 0 || carry !== active + 1);
  const runner = push + step >= need ? spirit : drainer;
  const boostCarry =
    canBoost && need === 2 && (runner === drainer || carry === active + 1);
  const pool = target >= 0 ? u8(NEAREST_POOL, target) : -1;
  const blocked = pool >= 0 && isEnemyAwakeMon(u16(position.cells, pool), active);
  const count = generateMoves(position, out, keys);
  let write = 0;
  for (let i = 0; i < count; i += 1) {
    const move = i32(out, i);
    const type = moveType(move);
    const from = moveFrom(move);
    const to = moveTo(move);
    let key = i32(keys, i);
    if (type === MOVE_MON && steps === 0) continue;
    if (key < SCORE_KEY) {
      if (type === MOVE_MON) {
        const kind = cellMonKind(u16(position.cells, from));
        const attacker = kind === KIND_DEMON || kind === KIND_MYSTIC;
        if (boostCarry && from === drainer && chebyshev(to, spirit) === 2)
          key += 1 << 16;
        if (blocked && attacker && chebyshev(to, pool) === 2) {
          key = 1 << 17;
        } else if (seekPickup && from === drainer) {
          key -= chebyshev(to, SUPERMANA_BASE_INDEX);
        } else if (seekPickup && from === spirit && relay >= 0) {
          key = 90_000 - Math.abs(chebyshev(to, relay) - 2);
        } else if (
          runner === spirit &&
          target >= 0 &&
          chebyshev(spirit, from) === 1 &&
          chebyshev(from, target) < chebyshev(spirit, target) &&
          chebyshev(to, target) >= chebyshev(from, target)
        ) {
          key = TACTICAL_THRESHOLD + chebyshev(to, spirit);
        } else if (from === spirit && target >= 0) {
          const priority = actions > 1 ? 1 << 16 : TACTICAL_THRESHOLD;
          key = priority - Math.abs(chebyshev(to, target) - 2);
        } else if (
          from !== runner &&
          !(actions > 0 && (from === spirit || from === drainer)) &&
          !(setups && squareIsPool(u8(position.squares, from)))
        ) {
          continue;
        }
      } else if (setups && squareIsPool(u8(position.squares, to))) {
        key = 1 << 17;
      } else if (type === MOVE_SPIRIT) {
        if (
          runner === spirit &&
          step === 0 &&
          assists !== 0 &&
          cellMana(u16(position.cells, to)) === active + 1 &&
          u8(POOL_DISTANCE, moveAux(move)) === 1
        ) {
          key = 1 << 18;
        } else if (actions > 0 && (key >= TACTICAL_THRESHOLD || to === drainer)) {
          const dest = moveAux(move);
          const exchange =
            carry &&
            need === 1 &&
            cellMana(u16(position.cells, to)) &&
            chebyshev(dest, drainer) === 1;
          const boost = to === drainer && canBoost;
          if (to === target || boost || dest === drainer || exchange) key += 1 << 18;
          else if (target < 0 && to !== drainer) key = 1;
        } else continue;
      } else continue;
    }
    keys[write] = key;
    out[write++] = move;
  }
  return write;
}
