import { describe, expect, it, vi } from "vitest";

import {
  KIND_ANGEL,
  KIND_DRAINER,
  KIND_SPIRIT,
  MANA_BLACK,
  MANA_WHITE,
  fastSquaresForVariant,
  makeManaCell,
  makeMonCell,
} from "../../src/automove/board.js";
import { evaluateWithTables } from "../../src/automove/evaluation.js";
import {
  DEFAULT_EVAL_TABLES,
  DEFAULT_WEIGHTS,
  LEARNED_PRO_WEIGHTS,
  createEvalTables,
  normalizeEvalWeights,
} from "../../src/automove/evaluation-weights.js";
import { ManaCache } from "../../src/automove/mana-evaluation.js";
import {
  AUX_NONE,
  FastPosition,
  MOD_NONE,
  MOVE_MANA,
  MOVE_MON,
  applyFastMove,
  encodeMove,
} from "../../src/automove/state.js";
import { DEFAULT_GAME_VARIANT } from "../../src/engine/board/config.js";
import { BOARD_CELLS } from "../../src/engine/board/geometry.js";
import { resetFastPosition } from "./test-helper.js";

function root(): FastPosition {
  const position = new FastPosition();
  const cells = new Uint16Array(BOARD_CELLS);
  cells[1] = makeManaCell(MANA_BLACK);
  cells[2] = makeManaCell(MANA_WHITE);
  cells[11] = makeMonCell(KIND_ANGEL, 0, 0, 0, 0);
  cells[24] = makeMonCell(KIND_SPIRIT, 0, 0, 0, 0);
  cells[25] = makeMonCell(KIND_DRAINER, 0, 0, 0, 0);
  cells[40] = makeMonCell(KIND_DRAINER, 1, 0, 0, 0);
  resetFastPosition(position, {
    cells,
    squares: fastSquaresForVariant(DEFAULT_GAME_VARIANT),
    blackScore: 4,
  });
  return position;
}

function moved(
  parent: FastPosition,
  from: number,
  to: number,
  type = MOVE_MON,
): FastPosition {
  const child = new FastPosition();
  child.copyFrom(parent);
  applyFastMove(child, encodeMove(type, from, to, AUX_NONE, MOD_NONE));
  return child;
}

describe("mana summaries", () => {
  it("reuses stable distances but recalculates pool access on each hit", () => {
    const position = root();
    const cache = new ManaCache();
    const attraction = vi.fn(() => DEFAULT_EVAL_TABLES.manaPointsAttraction);
    const tables = {
      ...DEFAULT_EVAL_TABLES,
      get manaPointsAttraction() {
        return attraction();
      },
    };
    const blocked = moved(position, 11, 0);
    const open = moved(position, 11, 22);
    const score = (child: FastPosition, threat: number) =>
      evaluateWithTables(child, tables, threat, cache);
    expect(score(open, 2_500)).toBe(
      evaluateWithTables(open, DEFAULT_EVAL_TABLES, 2_500),
    );
    expect(attraction).toHaveBeenCalled();
    attraction.mockClear();
    expect(score(blocked, 2_500)).toBe(
      evaluateWithTables(blocked, DEFAULT_EVAL_TABLES, 2_500),
    );
    expect(score(blocked, 2_500) - score(blocked, 0)).toBe(0);
    expect(score(open, 2_500) - score(open, 0)).toBe(-2_500);
    expect(attraction).not.toHaveBeenCalled();
    score(moved(position, 25, 26), 0);
    expect(attraction).toHaveBeenCalled();
  });

  it("distinguishes sibling mana moves, Drainers, independent roots and weight tables", () => {
    const position = root();
    const cache = new ManaCache();
    const shifted = moved(position, 2, 13, MOVE_MANA);
    const other = moved(position, 2, 14, MOVE_MANA);
    const drainer = moved(position, 25, 26);
    const reset = root();
    const cells = Uint16Array.from(reset.cells);
    cells[1] = makeManaCell(MANA_WHITE);
    resetFastPosition(reset, { cells });
    const custom = createEvalTables(
      normalizeEvalWeights({
        ...DEFAULT_WEIGHTS,
        manaDrainerControl: -1_000_000,
        manaPointsAttraction: 1_000_000,
      }),
    );
    for (const tables of [
      DEFAULT_EVAL_TABLES,
      createEvalTables(LEARNED_PRO_WEIGHTS),
      custom,
    ]) {
      for (const node of [
        position,
        shifted,
        other,
        position,
        drainer,
        reset,
        position,
      ]) {
        const expected = evaluateWithTables(node, tables);
        expect(evaluateWithTables(node, tables, 0, cache)).toBe(expected);
        expect(evaluateWithTables(node, tables, 0, cache)).toBe(expected);
      }
    }
  });
});
