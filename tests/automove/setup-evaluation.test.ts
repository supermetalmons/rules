import { expect, it } from "vitest";

import {
  KIND_ANGEL,
  KIND_DEMON,
  KIND_DRAINER,
  MANA_BLACK,
  MANA_SUPER,
  MANA_WHITE,
  fastSquaresForVariant,
  makeManaCell,
  makeMonCell,
} from "../../src/automove/board.js";
import { setupLead } from "../../src/automove/setup-evaluation.js";
import { FastPosition } from "../../src/automove/state.js";
import { GameVariant } from "../../src/engine/board/config.js";
import { BOARD_SIZE, BOARD_CELLS } from "../../src/engine/board/geometry.js";
import { resetFastPosition } from "./test-helper.js";

function board() {
  const cells = new Uint16Array(BOARD_CELLS);
  cells[2 * BOARD_SIZE + 2] = makeMonCell(KIND_DRAINER, 0, 0, 0, 0);
  cells[8 * BOARD_SIZE + 8] = makeMonCell(KIND_DRAINER, 1, 0, 0, 0);
  return cells;
}

function expectLead(cells: Uint16Array, expected: number) {
  const position = new FastPosition();
  const squares = fastSquaresForVariant(GameVariant.Classic);
  resetFastPosition(position, { cells, squares, active: 0 });
  expect(setupLead(position)).toBe(expected);
  resetFastPosition(position, { active: 1 });
  expect(setupLead(position)).toBe(expected === 0 ? 0 : -expected);
}

it("values both Drainers' trips, opposing pool blockers and supermana", () => {
  const cells = board();
  cells[BOARD_SIZE + 1] = makeManaCell(MANA_WHITE);
  expectLead(cells, -890);
  cells[0] = makeMonCell(KIND_ANGEL, 1, 0, 0, 0);
  expectLead(cells, -3_690);
  cells[0] = makeMonCell(KIND_ANGEL, 0, 0, 0, 0);
  expectLead(cells, -890);
  cells[BOARD_SIZE + 1] = makeManaCell(MANA_SUPER);
  expectLead(cells, 7_200);
  cells[2 * BOARD_SIZE + 2] = makeMonCell(KIND_DRAINER, 0, 2, 0, 0);
  expectLead(cells, -4_800);
});

it("cancels mirrored development, deliveries and carried loads exactly", () => {
  const cells = board();
  cells[7 * BOARD_SIZE + 5] = makeMonCell(KIND_DEMON, 0, 0, 0, 0);
  expectLead(cells, 800);
  cells[3 * BOARD_SIZE + 5] = makeMonCell(KIND_DEMON, 1, 0, 0, 0);
  expectLead(cells, 0);
  cells[9 * BOARD_SIZE + 9] = makeManaCell(MANA_BLACK);
  expectLead(cells, 890);
  cells[BOARD_SIZE + 1] = makeManaCell(MANA_WHITE);
  expectLead(cells, 0);
  cells[2 * BOARD_SIZE + 2] = makeMonCell(KIND_DRAINER, 0, 0, MANA_BLACK, 0);
  expectLead(cells, 4_280);
  cells[8 * BOARD_SIZE + 8] = makeMonCell(KIND_DRAINER, 1, 0, MANA_WHITE, 0);
  expectLead(cells, 0);
});
