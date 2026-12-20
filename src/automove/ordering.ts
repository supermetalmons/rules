import { BOARD_CELLS } from "../engine/board/geometry.js";
import { i32 } from "./board.js";
import { MOVE_MON, moveFrom, moveTo, moveType } from "./state.js";

const KEY_TT = 1 << 28;
const KEY_KILLER_A = 1 << 24;
const KEY_KILLER_B = 1 << 23;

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
      key += historyScore > 8191 ? 8191 : historyScore;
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
