import { describe, expect, it, vi } from "vitest";

import {
  KIND_SPIRIT,
  MANA_WHITE,
  makeManaCell,
  makeMonCell,
} from "../../src/automove/board.js";
import { MoveCache } from "../../src/automove/move-cache.js";
import * as generator from "../../src/automove/moves.js";
import { FastPosition } from "../../src/automove/state.js";
import { BOARD_CELLS, BOARD_SIZE } from "../../src/engine/board/geometry.js";
import { resetFastPosition } from "./test-helper.js";

function withTargets(count: number): FastPosition {
  const position = new FastPosition();
  const cells = new Uint16Array(BOARD_CELLS);
  cells[5 * BOARD_SIZE + 5] = makeMonCell(KIND_SPIRIT, 0, 0, 0, 0);
  const targets = [
    [3, 3],
    [3, 5],
    [3, 7],
    [5, 3],
    [5, 7],
    [7, 3],
  ] as const;
  for (const [row, column] of targets.slice(0, count)) {
    cells[row * BOARD_SIZE + column] = makeManaCell(MANA_WHITE);
  }
  resetFastPosition(position, { cells });
  return position;
}

describe("raw move cache", () => {
  it.each([5, 6])("retains full move lists for a Spirit with %i targets", (targets) => {
    const position = withTargets(targets);
    const moves = new Int32Array(generator.MAX_MOVES);
    const keys = new Int32Array(generator.MAX_MOVES);
    const expectedMoves = new Int32Array(generator.MAX_MOVES);
    const expectedKeys = new Int32Array(generator.MAX_MOVES);
    const count = generator.generateMoves(position, expectedMoves, expectedKeys);
    expect(count).toBe((targets + 1) * 8);

    const cache = new MoveCache();
    const generate = vi.spyOn(generator, "generateMoves");
    try {
      cache.beginSearch();
      for (let attempt = 0; attempt < 2; attempt += 1) {
        moves.fill(-1);
        keys.fill(-1);
        expect(cache.generate(position, moves, keys, -1, 0)).toBe(count);
        expect(moves.slice(0, count)).toEqual(expectedMoves.slice(0, count));
        expect(keys.slice(0, count)).toEqual(expectedKeys.slice(0, count));
      }
      expect(generate).toHaveBeenCalledTimes(count > 48 ? 2 : 1);
      cache.beginSearch();
      expect(cache.generate(position, moves, keys, -1, 0)).toBe(count);
      expect(generate).toHaveBeenCalledTimes(count > 48 ? 3 : 2);
    } finally {
      generate.mockRestore();
    }
  });

  it("distinguishes empty and non-empty lists with colliding keys", () => {
    const cache = new MoveCache();
    const moves = new Int32Array(generator.MAX_MOVES);
    const keys = new Int32Array(generator.MAX_MOVES);
    const empty = new FastPosition();
    const position = withTargets(1);
    expect(cache.generate(position, moves, keys, 0, 0)).toBe(16);
    expect(cache.generate(empty, moves, keys, 4096, 0)).toBe(0);
    expect(cache.generate(position, moves, keys, 4096, 4096)).toBe(16);
    expect(cache.generate(empty, moves, keys, 0, 0)).toBe(0);
  });
});
