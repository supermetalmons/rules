import { BOARD_CELLS } from "../engine/board/geometry.js";
import { ACTIONS_PER_TURN, MONS_MOVES_PER_TURN } from "../engine/board/config.js";
import { colorId } from "../engine/model/domain.js";
import { allocateWorkspace } from "./allocation.js";
import {
  canMoveManaForCounts,
  canMoveMonForCounts,
  canUseActionForCounts,
  shouldAdvanceTurnForCounts,
  shouldSuggestRegularManaStartsFromScalars,
  winnerForScores,
} from "../engine/rules/legality.js";
import {
  u8,
  COLOR_COUNT,
  CONS_BOMB,
  CONS_BOTH,
  KIND_ANGEL,
  MANA_SUPER,
  MON_BASE_INDEX,
  MON_ID_COUNT,
  MON_KIND_COUNT,
  OCC_CONS,
  OCC_MANA,
  OCC_MON,
  SUPERMANA_BASE_INDEX,
  WALK_STEPS,
  cellConsumable,
  cellCooldown,
  cellHashHi,
  cellHashLo,
  cellMana,
  cellMonColor,
  cellMonId,
  cellMonKind,
  cellOccupancy,
  chebyshev,
  hasCarry,
  i32,
  KIND_DRAINER,
  makeConsumableCell,
  makeManaCell,
  makeMonCell,
  manaScoreValue,
  monId,
  NEIGHBORS,
  squareIsPool,
  squareIsRegularForMovement,
  u16,
  walkStart,
  withCarry,
} from "./board.js";

export const MOVE_MON = 0;
export const MOVE_MANA = 1;
export const MOVE_MYSTIC = 2;
export const MOVE_DEMON = 3;
export const MOVE_SPIRIT = 4;
export const MOVE_BOMB = 5;

export const AUX_NONE = 127;
export const MOD_NONE = 0;
export const MOD_BOMB = 1;
export const MOD_POTION = 2;
export const MOD_IGNORED_STEP = 3;
export const FAST_MOVE_UNREPRESENTABLE = -2;

const PACKED_MANA_INDEX_CAPACITY = 16;
const LOCATIONS_OFFSET = Math.ceil(
  (BOARD_CELLS * Uint16Array.BYTES_PER_ELEMENT) / Int32Array.BYTES_PER_ELEMENT,
);
const FREE_MANA_OFFSET = LOCATIONS_OFFSET + MON_ID_COUNT;
const MANA_OFFSET = FREE_MANA_OFFSET + COLOR_COUNT;
const POTIONS_OFFSET = MANA_OFFSET + PACKED_MANA_INDEX_CAPACITY;
const PACKED_POSITION_WORDS = POTIONS_OFFSET + COLOR_COUNT;

export function encodeMove(
  type: number,
  from: number,
  to: number,
  aux: number,
  modifier: number,
): number {
  return type | (from << 3) | (to << 10) | (aux << 17) | (modifier << 24);
}

export const moveType = (move: number) => move & 7;
export const moveFrom = (move: number) => (move >> 3) & 127;
export const moveTo = (move: number) => (move >> 10) & 127;
export const moveAux = (move: number) => (move >> 17) & 127;
export const moveModifier = (move: number) => (move >> 24) & 3;

export function sameSquares(
  previous: ArrayLike<number> | undefined,
  current: ArrayLike<number>,
): boolean {
  if (previous === current) return true;
  if (previous?.length !== current.length) return false;
  for (let index = 0; index < current.length; index += 1) {
    if (u8(previous, index) !== u8(current, index)) return false;
  }
  return true;
}

type FastArrayView = ArrayLike<number> & Iterable<number>;

export type FastPositionSnapshot = {
  readonly cells: FastArrayView;
  readonly squares: FastArrayView;
  readonly whiteScore: number;
  readonly blackScore: number;
  readonly active: number;
  readonly monsMoves: number;
  readonly manaMoves: number;
  readonly actionsUsed: number;
  readonly potions: FastArrayView;
  readonly firstTurn: boolean;
};

declare const packedPosition: unique symbol;

export type FastPosition = FastPositionSnapshot &
  Readonly<{
    [packedPosition]: true;
    cells: FastArrayView & Pick<Uint16Array, "indexOf" | "some">;
    monLocations: FastArrayView;
    freeMana: FastArrayView;
    manaIndices: FastArrayView;
    manaCount: number;
    manaRevisions: object;
    manaRevision: number;
    hashLo: number;
    hashHi: number;
    copyFrom(other: FastPosition): void;
    reset(snapshot: FastPositionSnapshot): void;
  }>;

function checkLength(values: FastArrayView, expected: number, name: string): void {
  if (values.length !== expected) {
    throw new RangeError(`fast position ${name} length must be ${expected}`);
  }
}

class MutableFastPosition implements FastPosition {
  declare readonly [packedPosition]: true;
  private readonly storage = new Int32Array(PACKED_POSITION_WORDS);
  public readonly cells = new Uint16Array(this.storage.buffer, 0, BOARD_CELLS);
  public squares: Uint8Array = new Uint8Array(BOARD_CELLS);
  public readonly monLocations = this.storage
    .subarray(LOCATIONS_OFFSET, FREE_MANA_OFFSET)
    .fill(-1);
  public readonly freeMana = this.storage.subarray(FREE_MANA_OFFSET, MANA_OFFSET);
  public readonly manaIndices = this.storage.subarray(MANA_OFFSET, POTIONS_OFFSET);
  public readonly potions = this.storage.subarray(POTIONS_OFFSET);
  public manaCount = 0;
  public manaRevisions = { next: 1 };
  public manaRevision = 1;
  public whiteScore = 0;
  public blackScore = 0;
  public active = 0;
  public monsMoves = 0;
  public manaMoves = 0;
  public actionsUsed = 0;
  public firstTurn = false;
  public hashLo = 0;
  public hashHi = 0;

  public copyFrom(other: FastPosition): void {
    const source = other as MutableFastPosition;
    this.storage.set(source.storage);
    this.squares = source.squares;
    this.manaCount = source.manaCount;
    this.manaRevisions = source.manaRevisions;
    this.manaRevision = source.manaRevision;
    this.copyCounters(source);
    this.hashLo = source.hashLo;
    this.hashHi = source.hashHi;
  }

  public reset(snapshot: FastPositionSnapshot): void {
    checkLength(snapshot.cells, BOARD_CELLS, "cells");
    checkLength(snapshot.squares, BOARD_CELLS, "squares");
    checkLength(snapshot.potions, COLOR_COUNT, "potions");

    const squares = allocateWorkspace(() => new Uint8Array(snapshot.squares));
    let looseManaCount = 0;
    for (let index = 0; index < BOARD_CELLS; index += 1) {
      const cell = u16(snapshot.cells, index);
      if (
        cellOccupancy(cell) === OCC_MANA &&
        ++looseManaCount > this.manaIndices.length
      )
        throw new RangeError("fast mana index capacity exceeded");
    }

    this.cells.set(snapshot.cells);
    this.squares = squares;
    this.copyCounters(snapshot);
    this.potions.set(snapshot.potions);
    this.rebuildDerived();
  }

  private copyCounters(source: FastPositionSnapshot): void {
    this.whiteScore = source.whiteScore;
    this.blackScore = source.blackScore;
    this.active = source.active;
    this.monsMoves = source.monsMoves;
    this.manaMoves = source.manaMoves;
    this.actionsUsed = source.actionsUsed;
    this.firstTurn = source.firstTurn;
  }

  private rebuildDerived(): void {
    this.monLocations.fill(-1);
    this.freeMana.fill(0);
    this.manaIndices.fill(0);
    this.manaCount = 0;
    this.manaRevisions = { next: 1 };
    this.manaRevision = 1;
    let hashLo = 0;
    let hashHi = 0;
    for (let index = 0; index < BOARD_CELLS; index += 1) {
      const cell = u16(this.cells, index);
      if (cell === 0) continue;
      hashLo ^= cellHashLo(index, cell);
      hashHi ^= cellHashHi(index, cell);
      const occupancy = cellOccupancy(cell);
      if (occupancy === OCC_MON) {
        this.monLocations[cellMonId(cell)] = index;
      } else if (occupancy === OCC_MANA) {
        adjustFreeMana(this.freeMana, cell, 1);
        this.manaIndices[this.manaCount++] = index;
      }
    }
    this.hashLo = hashLo;
    this.hashHi = hashHi;
  }
}

export const FastPosition: new () => FastPosition = MutableFastPosition;

export function pickupDistance(position: FastPosition, color: number, at: number) {
  let distance = MONS_MOVES_PER_TURN + 1;
  for (let id = color; id < MON_ID_COUNT; id += COLOR_COUNT) {
    const from = i32(position.monLocations, id);
    if (from >= 0 && !cellCooldown(u16(position.cells, from)))
      distance = Math.min(distance, chebyshev(from, at));
  }
  return distance;
}

export function reachablePotion(position: FastPosition, steps: number): number {
  const { cells, active } = position;
  let best = steps + 1;
  let item = -1;
  const token = makeConsumableCell(CONS_BOTH);
  for (let i = cells.indexOf(token); i >= 0; i = cells.indexOf(token, i + 1)) {
    const distance = pickupDistance(position, active, i);
    if (distance >= best) continue;
    best = distance;
    item = i;
  }
  return item;
}

export function awakeAngelGuards(
  position: FastPosition,
  angelColor: number,
  target: number,
): boolean {
  const angel = i32(position.monLocations, monId(KIND_ANGEL, angelColor));
  return (
    angel >= 0 &&
    chebyshev(angel, target) === 1 &&
    !cellCooldown(u16(position.cells, angel))
  );
}

function adjustFreeMana(counts: Int32Array, cell: number, delta: number): void {
  const color = cellMana(cell) - 1;
  if (color >= 0 && color < COLOR_COUNT) counts[color] = i32(counts, color) + delta;
}

function markManaChange(position: MutableFastPosition): void {
  if (position.manaRevisions.next >= 1 << 30) position.manaRevisions = { next: 0 };
  position.manaRevision = ++position.manaRevisions.next;
}

function removeManaIndex(position: MutableFastPosition, index: number): void {
  markManaChange(position);
  const count = position.manaCount;
  for (let slot = 0; slot < count; slot += 1) {
    if (i32(position.manaIndices, slot) !== index) continue;
    for (let next = slot + 1; next < count; next += 1) {
      position.manaIndices[next - 1] = i32(position.manaIndices, next);
    }
    position.manaIndices[count - 1] = 0;
    position.manaCount = count - 1;
    return;
  }
  throw new RangeError(`missing fast mana index: ${index}`);
}

function insertManaIndex(position: MutableFastPosition, index: number): void {
  markManaChange(position);
  const count = position.manaCount;
  if (count >= position.manaIndices.length) {
    throw new RangeError("fast mana index capacity exceeded");
  }
  let slot = count;
  while (slot > 0 && i32(position.manaIndices, slot - 1) > index) {
    position.manaIndices[slot] = i32(position.manaIndices, slot - 1);
    slot -= 1;
  }
  position.manaIndices[slot] = index;
  position.manaCount = count + 1;
}

function setCell(position: MutableFastPosition, index: number, value: number): void {
  const previous = u16(position.cells, index);
  if (previous === value) return;
  if (previous !== 0) {
    position.hashLo ^= cellHashLo(index, previous);
    position.hashHi ^= cellHashHi(index, previous);
    const previousOccupancy = cellOccupancy(previous);
    if (previousOccupancy === OCC_MON) {
      const previousId = cellMonId(previous);
      if (i32(position.monLocations, previousId) === index) {
        position.monLocations[previousId] = -1;
      }
    } else if (previousOccupancy === OCC_MANA) {
      adjustFreeMana(position.freeMana, previous, -1);
      removeManaIndex(position, index);
    }
  }
  position.cells[index] = value;
  if (value !== 0) {
    position.hashLo ^= cellHashLo(index, value);
    position.hashHi ^= cellHashHi(index, value);
    const occupancy = cellOccupancy(value);
    if (occupancy === OCC_MON) {
      position.monLocations[cellMonId(value)] = index;
    } else if (occupancy === OCC_MANA) {
      adjustFreeMana(position.freeMana, value, 1);
      insertManaIndex(position, index);
    }
  }
}

function addPotion(position: MutableFastPosition, color: number): void {
  position.potions[color] = i32(position.potions, color) + 1;
}

function consumeAction(position: MutableFastPosition): void {
  const { active, potions } = position;
  if (position.actionsUsed < ACTIONS_PER_TURN) position.actionsUsed++;
  else potions[active] = i32(potions, active) - 1;
}

function faintMonAt(position: MutableFastPosition, cell: number): number {
  const kind = cellMonKind(cell);
  const color = cellMonColor(cell);
  const base = i32(MON_BASE_INDEX, monId(kind, color));
  setCell(position, base, makeMonCell(kind, color, 2, 0, 0));
  return base;
}

function supermanaBackToBase(position: MutableFastPosition): void {
  const existing = u16(position.cells, SUPERMANA_BASE_INDEX);
  if (cellOccupancy(existing) === OCC_MON && !hasCarry(existing)) {
    setCell(position, SUPERMANA_BASE_INDEX, withCarry(existing, MANA_SUPER));
  } else {
    setCell(position, SUPERMANA_BASE_INDEX, makeManaCell(MANA_SUPER));
  }
}

function faintTarget(position: MutableFastPosition, target: number, at: number): void {
  const base = faintMonAt(position, target);
  const mana = cellMana(target);
  if (mana === MANA_SUPER) supermanaBackToBase(position);
  else if (mana !== 0) setCell(position, at, makeManaCell(mana));
  if (cellConsumable(target) === CONS_BOMB && at !== base) setCell(position, at, 0);
}

function relocate(position: MutableFastPosition, move: number, type: number): void {
  const push = type === MOVE_SPIRIT;
  const from = push ? moveTo(move) : moveFrom(move);
  const to = push ? moveAux(move) : moveTo(move);
  const item = u16(position.cells, from);
  const destination = u16(position.cells, to);
  const mana = cellMana(item);
  if (push) consumeAction(position);
  else if (type === MOVE_MANA) position.manaMoves++;
  else position.monsMoves++;
  setCell(position, from, 0);
  setCell(position, to, item);
  if (destination) {
    const moving = cellOccupancy(item);
    if (moving === OCC_MANA) {
      setCell(position, to, withCarry(destination, mana));
    } else if (cellOccupancy(destination) === OCC_MANA) {
      if (mana) setCell(position, from, makeManaCell(mana));
      setCell(position, to, withCarry(item, cellMana(destination)));
    } else if (moving === OCC_CONS || destination === makeConsumableCell(CONS_BOTH)) {
      const mon = moving === OCC_CONS ? destination : item;
      if (moveModifier(move) === MOD_BOMB && !hasCarry(mon)) {
        setCell(position, to, withCarry(mon, 0, CONS_BOMB));
      } else {
        setCell(position, to, mon);
        addPotion(position, cellMonColor(mon));
      }
    }
  }
  if (mana && squareIsPool(u8(position.squares, to))) {
    const points = manaScoreValue(mana, position.active);
    if (position.active === 0) position.whiteScore += points;
    else position.blackScore += points;
    const cell = u16(position.cells, to);
    setCell(position, to, cellOccupancy(cell) === OCC_MON ? withCarry(cell, 0) : 0);
  }
}

function rangedAttack(position: MutableFastPosition, move: number): void {
  const to = moveTo(move);
  const target = u16(position.cells, to);
  setCell(position, to, 0);
  if (moveType(move) === MOVE_BOMB) {
    const from = moveFrom(move);
    setCell(position, from, withCarry(u16(position.cells, from), 0));
  } else consumeAction(position);
  faintTarget(position, target, to);
}

function applyDemonAction(position: MutableFastPosition, move: number): boolean {
  const from = moveFrom(move);
  const to = moveTo(move);
  const modifier = moveModifier(move);
  const aux = modifier === MOD_IGNORED_STEP ? AUX_NONE : moveAux(move);
  const demon = u16(position.cells, from);
  const target = u16(position.cells, to);
  const explosion = cellConsumable(target) === CONS_BOMB;
  setCell(position, from, 0);
  setCell(position, to, aux === AUX_NONE ? withCarry(demon, 0) : 0);
  consumeAction(position);
  if (target) faintTarget(position, target, to);
  if (explosion) faintMonAt(position, demon);
  if (aux !== AUX_NONE) {
    const item = modifier === MOD_BOMB ? CONS_BOMB : 0;
    setCell(position, aux, withCarry(demon, 0, item));
    if (modifier === MOD_POTION) addPotion(position, cellMonColor(demon));
  }
  return (
    !explosion || aux === AUX_NONE || aux === i32(MON_BASE_INDEX, cellMonId(demon))
  );
}

export function positionWinner(position: FastPosition): number {
  const winner = winnerForScores(position.whiteScore, position.blackScore);
  return winner === undefined ? -1 : colorId(winner);
}

export function canUseAction(position: FastPosition): boolean {
  const { firstTurn, actionsUsed, potions, active } = position;
  return canUseActionForCounts(firstTurn, actionsUsed, i32(potions, active));
}

export function manaStartsAllowed(
  position: FastPosition,
  rawMonStartCount: number,
): boolean {
  if (i32(position.freeMana, position.active) === 0) return false;
  return shouldSuggestRegularManaStartsFromScalars(
    position.firstTurn,
    position.monsMoves,
    position.manaMoves,
    position.actionsUsed,
    i32(position.potions, position.active),
    rawMonStartCount !== 0,
    true,
  );
}

export function manaMoveAllowed(position: FastPosition, destination: number): boolean {
  if (!squareIsRegularForMovement(u8(position.squares, destination))) return false;
  const target = u16(position.cells, destination);
  return (
    target === 0 ||
    (cellOccupancy(target) === OCC_MON &&
      cellMonKind(target) === KIND_DRAINER &&
      !hasCarry(target))
  );
}

export function walkDistance(
  position: FastPosition,
  from: number,
  to: number,
  budget: number,
  vacated = from,
  pushed = 0,
  landing = -1,
): number {
  const distance = chebyshev(from, to);
  if (distance <= 1 || distance > budget) return distance;
  const start = walkStart(from, to);
  const end = start + i32(NEIGHBORS.counts, from);
  let best = budget + 1;
  for (let i = start; i < end; i += 1) {
    const next = u8(WALK_STEPS, i);
    if (chebyshev(next, to) >= best - 1) break;
    if (
      next === landing ||
      !emptyAfterSpiritMoves(position, next, vacated, pushed) ||
      !squareIsRegularForMovement(position.squares[next] ?? 0)
    ) {
      continue;
    }
    const length =
      1 + walkDistance(position, next, to, best - 2, vacated, pushed, landing);
    if (length < best) best = length;
    if (best === distance) break;
  }
  return best;
}

export function emptyAfterSpiritMoves(
  position: FastPosition,
  index: number,
  spirit: number,
  pushed: number,
): boolean {
  if (index === spirit || position.cells[index] === 0) return true;
  for (let bits = pushed; bits; bits &= bits - 1) {
    if (position.manaIndices[31 - Math.clz32(bits & -bits)] === index) return true;
  }
  return false;
}

export function hasMovableFreeRegularMana(
  position: FastPosition,
  vacated = -1,
  occupied = -1,
  pushed = 0,
): boolean {
  if (!canMoveManaForCounts(position.firstTurn, position.manaMoves)) return false;
  if (i32(position.freeMana, position.active) === 0) return false;
  const mana = position.active + 1;
  for (let slot = 0; slot < position.manaCount; slot += 1) {
    const index = i32(position.manaIndices, slot);
    const cell = u16(position.cells, index);
    if (cellOccupancy(cell) !== OCC_MANA || cellMana(cell) !== mana) continue;
    const start = i32(NEIGHBORS.starts, index);
    const count = i32(NEIGHBORS.counts, index);
    for (let offset = 0; offset < count; offset += 1) {
      const destination = i32(NEIGHBORS.list, start + offset);
      if (destination === occupied) continue;
      if (manaMoveAllowed(position, destination)) return true;
      if (
        vacated !== -1 &&
        emptyAfterSpiritMoves(position, destination, vacated, pushed) &&
        squareIsRegularForMovement(u8(position.squares, destination))
      ) {
        return true;
      }
    }
  }
  return false;
}

function shouldAdvanceTurn(position: FastPosition): boolean {
  const { firstTurn, monsMoves, manaMoves } = position;
  const movable = canMoveMonForCounts(monsMoves) || hasMovableFreeRegularMana(position);
  return shouldAdvanceTurnForCounts(firstTurn, monsMoves, manaMoves, movable);
}

function advanceTurn(position: MutableFastPosition): void {
  position.active ^= 1;
  position.firstTurn = false;
  position.actionsUsed = 0;
  position.manaMoves = 0;
  position.monsMoves = 0;
  const active = position.active;
  for (let kind = 0; kind < MON_KIND_COUNT; kind += 1) {
    const index = i32(position.monLocations, monId(kind, active));
    if (index < 0) continue;
    const cell = u16(position.cells, index);
    const cooldown = cellCooldown(cell);
    if (cooldown && !hasCarry(cell))
      setCell(position, index, makeMonCell(kind, active, cooldown - 1, 0, 0));
  }
}

export function applyFastMove(position: FastPosition, move: number): number {
  const mutablePosition = position as MutableFastPosition;
  const type = moveType(move);
  let representable = true;
  switch (type) {
    case MOVE_MON:
    case MOVE_MANA:
    case MOVE_SPIRIT:
      relocate(mutablePosition, move, type);
      break;
    case MOVE_MYSTIC:
    case MOVE_BOMB:
      rangedAttack(mutablePosition, move);
      break;
    case MOVE_DEMON:
      representable = applyDemonAction(mutablePosition, move);
      break;
    default:
      throw new RangeError(`unsupported fast move type: ${type}`);
  }
  const winner = positionWinner(mutablePosition);
  if (winner === -1 && shouldAdvanceTurn(mutablePosition)) {
    advanceTurn(mutablePosition);
  }
  return representable ? winner : FAST_MOVE_UNREPRESENTABLE;
}
