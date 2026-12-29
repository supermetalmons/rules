import {
  ACTIONS_PER_TURN,
  MANA_MOVES_PER_TURN,
  MONS_MOVES_PER_TURN,
} from "../engine/board/config.js";
import { rethrowFastWorkspaceAllocation } from "./allocation.js";
import { COLOR_COUNT, Z_SCALAR_HI, Z_SCALAR_LO, i32 } from "./board.js";
import { WIN_VALUE } from "./evaluation.js";
import { MAX_PLY } from "./search-tuning.js";
import type { FastPosition } from "./state.js";

const CAPACITY = 1 << 20;
const MASK = CAPACITY - 1;
// At this size a 32-bit index plus the records costs as much as a dense table.
const DENSE_THRESHOLD = (CAPACITY * 3) / 4;
const TERMINAL_THRESHOLD = WIN_VALUE - MAX_PLY;
const SCORE_SHIFT = 9;

export const FLAG_EXACT = 0;
export const FLAG_LOWER = 1;
export const FLAG_UPPER = 2;
export const FLAG_MOVE_ONLY = 3;
export const FUTILITY_UPPER_TAG = 1 << 8;

// Low to high: 2 flag bits, 6 depth bits, futility tag, signed doubled score.
export function transpositionBound(
  depth: number,
  bestScore: number,
  alpha: number,
  beta: number,
  selective: boolean,
  cacheFutilityUpper: boolean,
  futilityEnvelope?: number,
): number | undefined {
  if (cacheFutilityUpper && futilityEnvelope !== undefined && bestScore <= alpha) {
    const upper = Math.max(bestScore, futilityEnvelope);
    if (Math.abs(upper) < TERMINAL_THRESHOLD) {
      return (
        ((upper * 2) << SCORE_SHIFT) | FUTILITY_UPPER_TAG | (depth << 2) | FLAG_UPPER
      );
    }
  }
  if (Math.abs(bestScore) >= TERMINAL_THRESHOLD) return undefined;
  const flag = selective
    ? FLAG_MOVE_ONLY
    : bestScore >= beta
      ? FLAG_LOWER
      : bestScore <= alpha
        ? FLAG_UPPER
        : FLAG_EXACT;
  return ((bestScore * 2) << SCORE_SHIFT) | (depth << 2) | flag;
}

export function boundFlag(bound: number): number {
  return bound & 3;
}

export function boundDepth(bound: number): number {
  return (bound >>> 2) & 63;
}

export function boundScore(bound: number): number {
  return (bound >> SCORE_SHIFT) / 2;
}

export function isFutilityBound(bound: number): boolean {
  return (bound & FUTILITY_UPPER_TAG) !== 0;
}

export function canReuseBound(
  bound: number,
  depth: number,
  alpha: number,
  beta: number,
  cacheFutilityUpper: boolean,
): boolean {
  const storedDepth = boundDepth(bound);
  if (storedDepth < depth) return false;
  const flag = boundFlag(bound);
  const score = boundScore(bound);
  if (isFutilityBound(bound)) {
    return (
      cacheFutilityUpper &&
      storedDepth === depth &&
      flag === FLAG_UPPER &&
      score <= alpha
    );
  }
  return (
    flag === FLAG_EXACT ||
    (flag === FLAG_LOWER && score >= beta) ||
    (flag === FLAG_UPPER && score <= alpha)
  );
}

function tableSlot(keyLo: number, keyHi: number): number {
  return (keyLo ^ (keyHi * 3)) & MASK;
}

export class TranspositionTable {
  #entries = new Int32Array(0);
  #index: Uint16Array | Uint32Array | undefined;
  #count = 0;
  #generation = 0;

  public prepare(checkTimeout: () => boolean, maxNodes = CAPACITY): boolean {
    const capacity = maxNodes < DENSE_THRESHOLD ? maxNodes : CAPACITY;
    const allocate = this.#entries.length < capacity * 4;
    if (allocate) {
      if (checkTimeout()) return false;
      try {
        const entries = new Int32Array(capacity * 4);
        this.#index =
          capacity === CAPACITY
            ? undefined
            : capacity <= 0xffff
              ? new Uint16Array(CAPACITY)
              : new Uint32Array(CAPACITY);
        this.#entries = entries;
        this.#generation = 0;
      } catch (error) {
        rethrowFastWorkspaceAllocation(error);
      }
    }
    if (this.#index !== undefined) {
      this.#count = 0;
    } else {
      if (this.#generation === MASK) {
        this.#entries.fill(0);
        this.#generation = 0;
      }
      this.#generation += 1;
    }
    return !allocate || !checkTimeout();
  }

  public lookup(keyLo: number, keyHi: number): number | undefined {
    let slot = tableSlot(keyLo, keyHi);
    if (this.#index !== undefined) {
      // An old index may point into this search's records. Check both key words.
      const record = this.#index[slot] ?? 0;
      if (record === 0 || record > this.#count) return undefined;
      slot = record - 1;
    } else {
      keyLo = (keyLo & ~MASK) | this.#generation;
    }
    const offset = slot << 2;
    return this.#entries[offset] === keyHi && this.#entries[offset + 1] === keyLo
      ? offset
      : undefined;
  }

  public boundAt(slot: number): number {
    return i32(this.#entries, slot + 2);
  }

  public moveAt(slot: number): number {
    return i32(this.#entries, slot + 3);
  }

  public store(keyLo: number, keyHi: number, bound: number, move: number): void {
    let slot = tableSlot(keyLo, keyHi);
    if (this.#index !== undefined) {
      // Each charged negamax call stores at most one record.
      if (this.#count * 4 >= this.#entries.length) {
        throw new RangeError("transposition table exceeded the search budget");
      }
      this.#count += 1;
      this.#index[slot] = this.#count;
      slot = this.#count - 1;
    } else {
      // The slot and keyHi recover the low 20 bits of keyLo.
      keyLo = (keyLo & ~MASK) | this.#generation;
    }
    const offset = slot << 2;
    this.#entries[offset] = keyHi;
    this.#entries[offset + 1] = keyLo;
    this.#entries[offset + 2] = bound;
    this.#entries[offset + 3] = move;
  }
}

const ACTIVE_STATES = COLOR_COUNT;
const MONS_MOVE_STATES = MONS_MOVES_PER_TURN + 1;
const MANA_MOVE_STATES = MANA_MOVES_PER_TURN + 1;
const ACTION_STATES = ACTIONS_PER_TURN + 1;
const FIRST_TURN_STATES = 2;
const POTION_BUCKET_STATES = 4;
const SCALAR_STATE_COUNT =
  ACTIVE_STATES *
  MONS_MOVE_STATES *
  MANA_MOVE_STATES *
  ACTION_STATES *
  FIRST_TURN_STATES *
  POTION_BUCKET_STATES *
  POTION_BUCKET_STATES;

if (
  Z_SCALAR_LO.length !== Z_SCALAR_HI.length ||
  Z_SCALAR_LO.length < SCALAR_STATE_COUNT
) {
  throw new RangeError(
    "fast scalar hash table is too small for the configured state space",
  );
}

export function scalarIndex(position: FastPosition): number {
  const whitePotions = i32(position.potions, 0);
  const blackPotions = i32(position.potions, 1);
  const whitePotionBucket = whitePotions > 2 ? 3 : whitePotions;
  const blackPotionBucket = blackPotions > 2 ? 3 : blackPotions;
  let scalar = blackPotionBucket;
  scalar = whitePotionBucket + POTION_BUCKET_STATES * scalar;
  scalar = (position.firstTurn ? 1 : 0) + FIRST_TURN_STATES * scalar;
  scalar = position.actionsUsed + ACTION_STATES * scalar;
  scalar = position.manaMoves + MANA_MOVE_STATES * scalar;
  scalar = position.monsMoves + MONS_MOVE_STATES * scalar;
  return position.active + ACTIVE_STATES * scalar;
}

export function stateKeyLo(position: FastPosition, scalar: number): number {
  return (
    position.hashLo ^
    i32(Z_SCALAR_LO, scalar) ^
    Math.imul(position.whiteScore, 0x9e3779b1) ^
    Math.imul(position.blackScore, 0x7f4a7c15) ^
    i32(position.potions, 0)
  );
}

export function stateKeyHi(position: FastPosition, scalar: number): number {
  return (
    position.hashHi ^
    i32(Z_SCALAR_HI, scalar) ^
    Math.imul(position.whiteScore, 0x85ebca6b) ^
    Math.imul(position.blackScore, 0xc2b2ae35) ^
    i32(position.potions, 1)
  );
}
