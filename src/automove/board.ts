import {
  COLOR_IDS,
  MON_KIND_IDS,
  colorId,
  manaScoreForOwnership,
} from "../engine/model/domain.js";
import { MonKind, type GameVariant, type Mon } from "../api/types.js";
import {
  ALL_GAME_VARIANTS,
  MON_BASE_LOCATIONS,
  SUPERMANA_BASE,
  squaresForVariant,
} from "../engine/board/config.js";
import { allocateWorkspace } from "./allocation.js";
import {
  bombReachableLocations,
  BOARD_CELLS,
  BOARD_CENTER_INDEX,
  BOARD_SIZE,
  demonReachableLocations,
  fromLocationIndex,
  locationBetween,
  locationDistance,
  locationIndex,
  mysticReachableLocations,
  nearbyLocations,
  spiritReachableLocations,
  type Location,
} from "../engine/board/geometry.js";

export const COLOR_COUNT = Object.keys(COLOR_IDS).length;
export const MON_KIND_COUNT = Object.keys(MON_KIND_IDS).length;
export const MON_ID_COUNT = COLOR_COUNT * MON_KIND_COUNT;

export const OCC_MANA = 1;
export const OCC_CONS = 2;
export const OCC_MON = 3;

export const MANA_WHITE = 1;
export const MANA_BLACK = 2;
export const MANA_SUPER = 3;

export const CONS_BOMB = 1;
export const CONS_POTION = 2;
export const CONS_BOTH = 3;

export const KIND_DEMON = MON_KIND_IDS[MonKind.Demon];
export const KIND_DRAINER = MON_KIND_IDS[MonKind.Drainer];
export const KIND_ANGEL = MON_KIND_IDS[MonKind.Angel];
export const KIND_SPIRIT = MON_KIND_IDS[MonKind.Spirit];
export const KIND_MYSTIC = MON_KIND_IDS[MonKind.Mystic];

const SQ_REGULAR = 0;
const SQ_CONSUMABLE_BASE = 1;
export const SQ_SUPERMANA_BASE = 2;
const SQ_MANA_BASE = 3;
const SQ_POOL = 5;
export const SQ_MON_BASE = 7;

export const SUPERMANA_BASE_INDEX = locationIndex(SUPERMANA_BASE);

export const cellOccupancy = (cell: number) => cell & 3;
export const cellMonKind = (cell: number) => (cell >> 2) & 7;
export const cellMonColor = (cell: number) => (cell >> 5) & 1;
export const cellCooldown = (cell: number) => (cell >> 6) & 3;
export const cellMana = (cell: number) => (cell >> 8) & 3;
export const cellConsumable = (cell: number) => (cell >> 10) & 3;
export const hasCarry = (cell: number) =>
  cellMana(cell) !== 0 || cellConsumable(cell) !== 0;
export const withCarry = (mon: number, mana: number, consumable = 0) =>
  (mon & 0xff) | (mana << 8) | (consumable << 10);

export function damagingAttackCanComplete(cell: number): boolean {
  const consumable = cellConsumable(cell);
  return consumable === 0 || consumable === CONS_BOMB;
}

export function makeMonCell(
  kind: number,
  color: number,
  cooldown: number,
  mana: number,
  consumable: number,
): number {
  const mon = OCC_MON | (kind << 2) | (color << 5) | (cooldown << 6);
  return withCarry(mon, mana, consumable);
}

export const makeManaCell = (mana: number) => OCC_MANA | (mana << 8);
export const makeConsumableCell = (item: number) => OCC_CONS | (item << 10);

export function manaScoreValue(mana: number, color: number): number {
  return manaScoreForOwnership(mana === MANA_SUPER, mana - 1 === color);
}

export const monId = (kind: number, color: number) => kind * COLOR_COUNT + color;
export const cellMonId = (cell: number) => monId(cellMonKind(cell), cellMonColor(cell));

export const squareIsRegularForMovement = (square: number) =>
  square !== SQ_SUPERMANA_BASE && square < SQ_MON_BASE;
export const squareIsPool = (square: number) =>
  square >= SQ_POOL && square < SQ_MON_BASE;
export const monBaseSquare = (kind: number, color: number) =>
  SQ_MON_BASE + monId(kind, color);

export const u8 = (array: ArrayLike<number>, index: number) => array[index] ?? 0;
export const u16 = (array: ArrayLike<number>, index: number) => array[index] ?? 0;
export const i32 = (array: ArrayLike<number>, index: number) => array[index] ?? 0;

export function at<Value>(items: readonly Value[], index: number): Value {
  const value = items[index];
  if (value === undefined) {
    throw new RangeError("automove search slot index out of range");
  }
  return value;
}

export function fastMonCellFromMon(mon: Mon, mana: number, consumable: number): number {
  const kind = MON_KIND_IDS[mon.kind];
  return makeMonCell(kind, colorId(mon.color), mon.cooldown, mana, consumable);
}

function buildSquares(variant: GameVariant): Uint8Array {
  return Uint8Array.from(squaresForVariant(variant), (square) => {
    switch (square.kind) {
      case "regular":
        return SQ_REGULAR;
      case "consumable-base":
        return SQ_CONSUMABLE_BASE;
      case "supermana-base":
        return SQ_SUPERMANA_BASE;
      case "mana-base":
        return SQ_MANA_BASE + colorId(square.color);
      case "mana-pool":
        return SQ_POOL + colorId(square.color);
      case "mon-base":
        return monBaseSquare(MON_KIND_IDS[square.monKind], colorId(square.color));
    }
  });
}

const SQUARES_BY_VARIANT = new Map<GameVariant, Uint8Array>(
  ALL_GAME_VARIANTS.map((variant) => [variant, buildSquares(variant)]),
);

export function fastSquaresForVariant(variant: GameVariant): Uint8Array {
  const squares = SQUARES_BY_VARIANT.get(variant);
  if (squares === undefined) {
    throw new TypeError(`unsupported game variant: ${variant}`);
  }
  return allocateWorkspace(() => squares.slice());
}

const BASE_SQUARES = fastSquaresForVariant(at(ALL_GAME_VARIANTS, 0));

export const MON_BASE_INDEX = (() => {
  const table = new Int32Array(MON_ID_COUNT).fill(-1);
  for (const location of MON_BASE_LOCATIONS) {
    const index = locationIndex(location);
    const square = u8(BASE_SQUARES, index);
    if (square >= SQ_MON_BASE) {
      table[square - SQ_MON_BASE] = index;
    }
  }
  return table;
})();

const LOCATIONS = Array.from({ length: BOARD_CELLS }, (_, i) => fromLocationIndex(i));

function buildOffsetTable(
  reachableLocations: (origin: Location) => readonly Location[],
) {
  const offsets: number[] = [];
  const counts = new Int32Array(BOARD_CELLS);
  const starts = new Int32Array(BOARD_CELLS);
  for (const [index, origin] of LOCATIONS.entries()) {
    starts[index] = offsets.length;
    const targets = reachableLocations(origin)
      .map(locationIndex)
      .sort((left, right) => left - right);
    offsets.push(...targets);
    counts[index] = targets.length;
  }
  return { list: new Int32Array(offsets), starts, counts } as const;
}

export const NEIGHBORS = buildOffsetTable(nearbyLocations);
export const MYSTIC_TARGETS = buildOffsetTable(mysticReachableLocations);
export const DEMON_TARGETS = buildOffsetTable(demonReachableLocations);
export const SPIRIT_TARGETS = buildOffsetTable(spiritReachableLocations);
export const BOMB_TARGETS = buildOffsetTable(bombReachableLocations);

function pairTable(measure: (from: Location, to: Location) => number): Uint8Array {
  const table = new Uint8Array(BOARD_CELLS * BOARD_CELLS);
  let index = 0;
  for (const from of LOCATIONS) {
    for (const to of LOCATIONS) table[index++] = measure(from, to);
  }
  return table;
}

const CHEBYSHEV = pairTable(locationDistance);
const MIDPOINT_TABLE = pairTable((a, b) => locationIndex(locationBetween(a, b)));

export const chebyshev = (from: number, to: number) =>
  CHEBYSHEV[from * BOARD_CELLS + to] ?? 0;
export const midpoint = (from: number, to: number) =>
  MIDPOINT_TABLE[from * BOARD_CELLS + to] ?? 0;

const WALK_STRIDE = Math.max(...NEIGHBORS.counts);
export const walkStart = (from: number, to: number) =>
  (from * BOARD_CELLS + to) * WALK_STRIDE;

export const WALK_STEPS = (() => {
  const steps = new Uint8Array(BOARD_CELLS * BOARD_CELLS * WALK_STRIDE);
  for (let from = 0; from < BOARD_CELLS; from++) {
    const start = i32(NEIGHBORS.starts, from);
    const end = start + i32(NEIGHBORS.counts, from);
    for (let to = 0; to < BOARD_CELLS; to++) {
      const distance = chebyshev(from, to);
      let slot = walkStart(from, to);
      for (let d = distance - 1; d <= distance + 1; d++) {
        for (let i = start; i < end; i++) {
          const next = i32(NEIGHBORS.list, i);
          if (chebyshev(next, to) === d) steps[slot++] = next;
        }
      }
    }
  }
  return steps;
})();

export const POOL_INDICES = Int32Array.from(
  [...BASE_SQUARES.keys()].filter((i) => squareIsPool(u8(BASE_SQUARES, i))),
);
export const OWN_POOL_DISTANCE = new Uint8Array(BOARD_CELLS * COLOR_COUNT).fill(
  BOARD_SIZE,
);
export const NEAREST_POOL = new Uint8Array(BOARD_CELLS);
export const POOL_DISTANCE = new Uint8Array(BOARD_CELLS).fill(BOARD_SIZE);
for (const pool of POOL_INDICES) {
  const offset = (u8(BASE_SQUARES, pool) - SQ_POOL) * BOARD_CELLS;
  for (let i = 0; i < BOARD_CELLS; i++) {
    const distance = chebyshev(i, pool);
    const own = offset + i;
    if (distance < u8(OWN_POOL_DISTANCE, own)) OWN_POOL_DISTANCE[own] = distance;
    if (distance < u8(POOL_DISTANCE, i)) {
      NEAREST_POOL[i] = pool;
      POOL_DISTANCE[i] = distance;
    }
  }
}

export const CENTER_ROW_DISTANCE = Uint8Array.from(LOCATIONS, ({ i }) =>
  Math.abs(BOARD_CENTER_INDEX - i),
);

function xorshift(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state | 0;
  };
}

function randomTable(next: () => number, size: number): Int32Array {
  const table = new Int32Array(size);
  for (let index = 0; index < size; index += 1) table[index] = next();
  return table;
}

const RANDOM = xorshift(0x2f6e2b1);

const MON_COOLDOWN_STATES = 3;
const MON_SLOTS = 1 + MON_ID_COUNT * MON_COOLDOWN_STATES;
const Z_MON_LO = randomTable(RANDOM, BOARD_CELLS * MON_SLOTS);
const Z_MON_HI = randomTable(RANDOM, BOARD_CELLS * MON_SLOTS);
const Z_MANA_LO = randomTable(RANDOM, BOARD_CELLS * 4);
const Z_MANA_HI = randomTable(RANDOM, BOARD_CELLS * 4);
const Z_CONS_LO = randomTable(RANDOM, BOARD_CELLS * 4);
const Z_CONS_HI = randomTable(RANDOM, BOARD_CELLS * 4);
const Z_SCALAR_SIZE = 2048;
export const Z_SCALAR_LO = randomTable(RANDOM, Z_SCALAR_SIZE);
export const Z_SCALAR_HI = randomTable(RANDOM, Z_SCALAR_SIZE);

function monSlot(cell: number): number {
  if (cellOccupancy(cell) !== OCC_MON) return 0;
  return 1 + cellMonId(cell) * MON_COOLDOWN_STATES + cellCooldown(cell);
}

export function cellHashLo(index: number, cell: number): number {
  if (cell === 0) return 0;
  return (
    i32(Z_MON_LO, index * MON_SLOTS + monSlot(cell)) ^
    i32(Z_MANA_LO, index * 4 + cellMana(cell)) ^
    i32(Z_CONS_LO, index * 4 + cellConsumable(cell))
  );
}

export function cellHashHi(index: number, cell: number): number {
  if (cell === 0) return 0;
  return (
    i32(Z_MON_HI, index * MON_SLOTS + monSlot(cell)) ^
    i32(Z_MANA_HI, index * 4 + cellMana(cell)) ^
    i32(Z_CONS_HI, index * 4 + cellConsumable(cell))
  );
}
