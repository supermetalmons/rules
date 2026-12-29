import { expect } from "vitest";

import {
  COLOR_COUNT,
  MON_ID_COUNT,
  OCC_MANA,
  OCC_MON,
  cellHashHi,
  cellHashLo,
  cellMana,
  cellMonColor,
  cellMonKind,
  cellOccupancy,
  monId,
} from "../../src/automove/board.js";
import type { FastPosition, FastPositionSnapshot } from "../../src/automove/state.js";
import type { Input } from "../../src/engine/model/domain.js";
import { BOARD_CELLS, type Location } from "../../src/engine/board/geometry.js";
export { gameWith } from "../helpers/game.js";

export const THREE_PUSH_FINISH_FEN =
  "0 2 b 0 0 1 0 2 14 n01xxmn03d0xn05/n11/n02a0xn04xxmxxmn02/n11/n02s0xxxmn01xxmn05/n01y0xn09/n05xxMY0xxxMn03/n03A0xn01e0xxxMn04/n02D0Un03S0xn04/n01xxMn09/E0xn10";

export const HALF_POINT_SCOUT_FEN =
  "3 0 b 0 0 0 0 0 8 n03y0xs0xd0xa0xn04/n11/n11/n04xxmn01xxmn04/n03xxmn02e0xn02xxmn01/xxQn05xxmn03xxQ/n03xxMn01xxMn01xxMn03/n04xxMn06/n02E0xn08/n04A0xn01S0xn04/D0xn06Y0xn03";

export function locationInput(at: Location): Input {
  return { kind: "location", location: at };
}

function fastPositionResetSnapshot(position: FastPosition) {
  return {
    cells: [...position.cells],
    squares: [...position.squares],
    whiteScore: position.whiteScore,
    blackScore: position.blackScore,
    active: position.active,
    monsMoves: position.monsMoves,
    manaMoves: position.manaMoves,
    actionsUsed: position.actionsUsed,
    potions: [...position.potions],
    firstTurn: position.firstTurn,
  };
}

export function fastPositionSnapshot(position: FastPosition) {
  return {
    ...fastPositionResetSnapshot(position),
    monLocations: [...position.monLocations],
    freeMana: [...position.freeMana],
    manaIndices: [...position.manaIndices],
    manaCount: position.manaCount,
    hashLo: position.hashLo,
    hashHi: position.hashHi,
  };
}

export function resetFastPosition(
  position: FastPosition,
  overrides: Partial<FastPositionSnapshot>,
): void {
  position.reset({ ...fastPositionResetSnapshot(position), ...overrides });
}

export function expectFastPositionInvariants(
  position: FastPosition,
  label?: string,
): void {
  const expectedMonLocations = new Int32Array(MON_ID_COUNT).fill(-1);
  const expectedFreeMana = new Int32Array(COLOR_COUNT);
  const looseManaIndices: number[] = [];
  const expectedManaIndices = new Int32Array(position.manaIndices.length);
  let hashLo = 0;
  let hashHi = 0;

  for (let index = 0; index < BOARD_CELLS; index += 1) {
    const cell = position.cells[index] ?? 0;
    if (cell === 0) continue;
    hashLo ^= cellHashLo(index, cell);
    hashHi ^= cellHashHi(index, cell);
    const occupancy = cellOccupancy(cell);
    if (occupancy === OCC_MON) {
      expectedMonLocations[monId(cellMonKind(cell), cellMonColor(cell))] = index;
    } else if (occupancy === OCC_MANA) {
      const mana = cellMana(cell);
      if (mana === 1 || mana === 2) {
        expectedFreeMana[mana - 1] = (expectedFreeMana[mana - 1] ?? 0) + 1;
      }
      looseManaIndices.push(index);
      if (looseManaIndices.length <= expectedManaIndices.length) {
        expectedManaIndices[looseManaIndices.length - 1] = index;
      }
    }
  }

  expect([...position.monLocations], label).toEqual([...expectedMonLocations]);
  expect([...position.freeMana], label).toEqual([...expectedFreeMana]);
  expect(looseManaIndices.length, label).toBeLessThanOrEqual(
    expectedManaIndices.length,
  );
  expect(position.manaCount, label).toBe(looseManaIndices.length);
  expect([...position.manaIndices], label).toEqual([...expectedManaIndices]);
  expect(position.hashLo, label).toBe(hashLo);
  expect(position.hashHi, label).toBe(hashHi);
}
