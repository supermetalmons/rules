import { i32 } from "./board.js";
import { generateMoves } from "./moves.js";
import type { FastPosition } from "./state.js";

const CAPACITY = 4096;
const MAX_CACHED_MOVES = 48;
const ENTRY_WORDS = 4 + 2 * MAX_CACHED_MOVES;

export class MoveCache {
  readonly #entries = new Int32Array(CAPACITY * ENTRY_WORDS);
  #epoch = 1;

  public beginSearch(): void {
    if (this.#epoch === 0x7fff_ffff) {
      this.#entries.fill(0);
      this.#epoch = 0;
    }
    this.#epoch += 1;
  }

  public generate(
    position: FastPosition,
    moves: Int32Array,
    keys: Int32Array,
    keyLo: number,
    keyHi: number,
  ): number {
    const offset = ((keyLo ^ (keyHi * 3)) & (CAPACITY - 1)) * ENTRY_WORDS;
    const entries = this.#entries;
    if (
      entries[offset] === keyLo &&
      entries[offset + 1] === keyHi &&
      entries[offset + 2] === this.#epoch
    ) {
      const count = i32(entries, offset + 3);
      for (let index = 0; index < count; index += 1) {
        moves[index] = i32(entries, offset + 4 + index * 2);
        keys[index] = i32(entries, offset + 5 + index * 2);
      }
      return count;
    }

    const count = generateMoves(position, moves, keys);
    if (count <= MAX_CACHED_MOVES) {
      entries[offset] = keyLo;
      entries[offset + 1] = keyHi;
      entries[offset + 2] = this.#epoch;
      entries[offset + 3] = count;
      for (let index = 0; index < count; index += 1) {
        entries[offset + 4 + index * 2] = i32(moves, index);
        entries[offset + 5 + index * 2] = i32(keys, index);
      }
    }
    return count;
  }
}
