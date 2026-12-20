import { afterEach, describe, expect, it, vi } from "vitest";

import {
  KIND_ANGEL,
  MANA_SUPER,
  makeManaCell,
  makeMonCell,
} from "../../src/automove/board.js";
import { tryLoadPosition } from "../../src/automove/bridge.js";
import { MoveCache } from "../../src/automove/move-cache.js";
import { TACTICAL_THRESHOLD } from "../../src/automove/moves.js";
import * as ordering from "../../src/automove/ordering.js";
import { FastSearcher } from "../../src/automove/search.js";
import {
  AUX_NONE,
  FastPosition,
  MOD_NONE,
  MOVE_MANA,
  MOVE_MON,
  encodeMove,
} from "../../src/automove/state.js";
import { BOARD_CELLS } from "../../src/engine/board/geometry.js";
import { MonsGame } from "../../src/engine/game/mons-game.js";
import { resetFastPosition } from "./test-helper.js";

const { QUIET_TAIL, canDeferTail, orderingHint } = ordering;
const first = encodeMove(MOVE_MON, 12, 13, AUX_NONE, MOD_NONE);
const second = encodeMove(MOVE_MON, 12, 23, AUX_NONE, MOD_NONE);
const mana = encodeMove(MOVE_MANA, 24, 25, AUX_NONE, MOD_NONE);

afterEach(() => vi.restoreAllMocks());

describe("quiet tail ordering", () => {
  it("reserves room for the entire history bonus on the strongest alternative", () => {
    const buffer = Int32Array.of(first, second);
    const keys = Int32Array.of(TACTICAL_THRESHOLD, TACTICAL_THRESHOLD - 8192);
    expect(orderingHint(first, buffer, keys, 1)).toBe(first);
    expect(orderingHint(first, buffer, keys, 2)).toBe(first | QUIET_TAIL);
    expect(orderingHint(second, buffer, keys, 2)).toBe(second);
    keys[1] = TACTICAL_THRESHOLD - 8191;
    expect(orderingHint(first, buffer, keys, 2)).toBe(first);
  });

  it.each(["tied", "killer", "transposition"])(
    "keeps both leading moves when the alternative is %s",
    (kind) => {
      const extra = encodeMove(MOVE_MON, 12, 11, AUX_NONE, MOD_NONE);
      const buffer = Int32Array.of(mana, extra, first, second);
      const keys = Int32Array.of(
        0,
        1,
        TACTICAL_THRESHOLD,
        kind === "tied" ? TACTICAL_THRESHOLD : 0,
      );
      ordering.orderMoves(
        buffer,
        keys,
        4,
        0,
        kind === "transposition" ? second : 0,
        kind === "killer" ? second : 0,
        0,
        new Int32Array(BOARD_CELLS * BOARD_CELLS),
        0,
      );
      ordering.selectBest(buffer, keys, 2, 4);
      expect([...buffer.slice(0, 2)]).toEqual(
        kind === "tied" ? [first, second] : [second, first],
      );
      expect(orderingHint(first, buffer, keys, 4)).toBe(first);
      expect(orderingHint(second, buffer, keys, 4)).toBe(second);
    },
  );

  it.each([0, 1])("checks both killer origins for active color %i", (active) => {
    const position = new FastPosition();
    const cells = new Uint16Array(BOARD_CELLS);
    const hint = first | QUIET_TAIL;
    expect(canDeferTail(position, first, 0, 0)).toBe(false);
    expect(canDeferTail(position, hint, second, mana)).toBe(true);
    cells[12] = makeMonCell(KIND_ANGEL, active, 0, 0, 0);
    cells[24] = makeManaCell(active + 1);
    resetFastPosition(position, { active, cells });
    expect(canDeferTail(position, hint, first, 0)).toBe(true);
    expect(canDeferTail(position, hint, second, 0)).toBe(false);
    expect(canDeferTail(position, hint, first, mana)).toBe(false);
    cells[12] = makeMonCell(KIND_ANGEL, active ^ 1, 0, 0, 0);
    for (const other of [2 - active, MANA_SUPER]) {
      cells[24] = makeManaCell(other);
      resetFastPosition(position, { active, cells });
      expect(canDeferTail(position, hint, second, mana)).toBe(true);
    }
  });

  it("reuses stored hints to skip move lists without changing the search result", () => {
    const run = () => {
      const searcher = new FastSearcher();
      expect(tryLoadPosition(searcher.root, new MonsGame(), 6)).toBe(true);
      return searcher.search({ maxDepth: 6, maxNodes: 16_000 }, () => false);
    };
    const generate = vi.spyOn(MoveCache.prototype, "generate");
    const result = run();
    const lazyCalls = generate.mock.calls.length;
    generate.mockClear();
    vi.spyOn(ordering, "canDeferTail").mockReturnValue(false);
    expect(run()).toEqual(result);
    expect(generate.mock.calls.length).toBeGreaterThan(lazyCalls);
  });
});
