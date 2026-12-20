import { BOARD_CELLS } from "../engine/board/geometry.js";
import {
  OCC_MANA,
  OCC_MON,
  cellMana,
  cellMonColor,
  cellOccupancy,
  i32,
  u16,
} from "./board.js";
import { TACTICAL_THRESHOLD } from "./moves.js";
import { MOVE_MON, moveFrom, moveTo, moveType, type FastPosition } from "./state.js";

const KEY_TT = 1 << 28;
const KEY_KILLER_A = 1 << 24;
const KEY_KILLER_B = 1 << 23;

const HISTORY_LIMIT = 8191;

// Packed moves use bits 0–25. The flag describes the alternatives, never a score bound.
export const QUIET_TAIL = 1 << 26;

export function orderingHint(
  move: number,
  buffer: Int32Array,
  keys: Int32Array,
  count: number,
): number {
  if (count < 2) return move;
  // The top two slots stay fixed throughout the search. Even a later maximum
  // history bonus must leave every alternative below the tactical threshold.
  const other = move === i32(buffer, 0) ? 1 : 0;
  return i32(keys, other) + HISTORY_LIMIT < TACTICAL_THRESHOLD
    ? move | QUIET_TAIL
    : move;
}

function possibleKiller(
  position: FastPosition,
  killer: number,
  preferred: number,
): boolean {
  if (killer === 0 || killer === preferred) return false;
  const cell = u16(position.cells, moveFrom(killer));
  return cellOccupancy(cell) === OCC_MON
    ? cellMonColor(cell) === position.active
    : cellOccupancy(cell) === OCC_MANA && cellMana(cell) === position.active + 1;
}

export function canDeferTail(
  position: FastPosition,
  hint: number,
  killerA: number,
  killerB: number,
): boolean {
  if ((hint & QUIET_TAIL) === 0) return false;
  const preferred = hint & ~QUIET_TAIL;
  return (
    !possibleKiller(position, killerA, preferred) &&
    !possibleKiller(position, killerB, preferred)
  );
}

export function orderMoves(
  buffer: Int32Array,
  keys: Int32Array,
  count: number,
  commutingMove: number,
  ttMove: number,
  killerA: number,
  killerB: number,
  history: Int32Array,
  historyBase: number,
): number {
  const previousFrom = moveFrom(commutingMove);
  const previousTo = moveTo(commutingMove);
  let write = 0;
  let bestSlot = 0;
  let bestKey = -2147483648;
  let secondSlot = 1;
  let secondKey = -2147483648;
  let firstKey = -2147483648;
  let tailSlot = 1;
  let tailKey = -2147483648;
  for (let read = 0; read < count; read += 1) {
    const move = i32(buffer, read);
    if (move < commutingMove && moveType(move) === MOVE_MON) {
      const from = moveFrom(move);
      const to = moveTo(move);
      if (
        from !== previousFrom &&
        from !== previousTo &&
        to !== previousFrom &&
        to !== previousTo
      ) {
        continue;
      }
    }
    let key = i32(keys, read);
    if (move === ttMove) key += KEY_TT;
    else if (move === killerA) key += KEY_KILLER_A;
    else if (move === killerB) key += KEY_KILLER_B;
    else {
      const historyScore = i32(
        history,
        historyBase + moveFrom(move) * BOARD_CELLS + moveTo(move),
      );
      key += historyScore > HISTORY_LIMIT ? HISTORY_LIMIT : historyScore;
    }
    if (write !== read) buffer[write] = move;
    keys[write] = key;
    const finalKey = i32(keys, write);
    if (write === 0) {
      firstKey = finalKey;
      bestKey = finalKey;
    } else {
      if (finalKey > bestKey) {
        bestKey = finalKey;
        bestSlot = write;
        if (tailKey >= firstKey) {
          secondKey = tailKey;
          secondSlot = tailSlot;
        } else {
          secondKey = firstKey;
          secondSlot = write;
        }
      } else if (write === 1 || finalKey > secondKey) {
        secondKey = finalKey;
        secondSlot = write;
      }
      if (write === 1 || finalKey > tailKey) {
        tailKey = finalKey;
        tailSlot = write;
      }
    }
    write += 1;
  }
  if (write === 0 && commutingMove !== 0) {
    return orderMoves(
      buffer,
      keys,
      count,
      0,
      ttMove,
      killerA,
      killerB,
      history,
      historyBase,
    );
  }
  if (bestSlot !== 0) {
    const move = i32(buffer, 0);
    buffer[0] = i32(buffer, bestSlot);
    buffer[bestSlot] = move;
    keys[bestSlot] = i32(keys, 0);
    keys[0] = bestKey;
  }
  if (write > 1 && secondSlot !== 1) {
    const move = i32(buffer, 1);
    buffer[1] = i32(buffer, secondSlot);
    buffer[secondSlot] = move;
    keys[secondSlot] = i32(keys, 1);
    keys[1] = secondKey;
  }
  return write;
}

export function selectBest(
  buffer: Int32Array,
  keys: Int32Array,
  index: number,
  count: number,
): void {
  let bestSlot = index;
  let bestKey = i32(keys, index);
  for (let slot = index + 1; slot < count; slot += 1) {
    const key = i32(keys, slot);
    if (key > bestKey) {
      bestKey = key;
      bestSlot = slot;
    }
  }
  if (bestSlot === index) return;
  const move = i32(buffer, index);
  buffer[index] = i32(buffer, bestSlot);
  buffer[bestSlot] = move;
  keys[bestSlot] = i32(keys, index);
  keys[index] = bestKey;
}

export function recordCutoff(
  killers: Int32Array,
  history: Int32Array,
  position: FastPosition,
  move: number,
  ply: number,
  depth: number,
  tactical: boolean,
): void {
  if (tactical) return;
  const killerIndex = ply * 2;
  if (i32(killers, killerIndex) !== move) {
    killers[killerIndex + 1] = i32(killers, killerIndex);
    killers[killerIndex] = move;
  }
  const historyIndex =
    position.active * BOARD_CELLS * BOARD_CELLS +
    moveFrom(move) * BOARD_CELLS +
    moveTo(move);
  const updated = i32(history, historyIndex) + depth * depth;
  history[historyIndex] = updated > 1 << 20 ? 1 << 20 : updated;
}
