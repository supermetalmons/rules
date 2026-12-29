import { describe, expect, it } from "vitest";

import {
  COLOR_COUNT,
  CONS_BOMB,
  CONS_BOTH,
  CONS_POTION,
  KIND_ANGEL,
  KIND_DEMON,
  KIND_DRAINER,
  KIND_SPIRIT,
  MANA_BLACK,
  MANA_SUPER,
  MANA_WHITE,
  fastSquaresForVariant,
  makeConsumableCell,
  makeManaCell,
  makeMonCell,
} from "../../src/automove/board.js";
import {
  MAX_MOVES,
  generateFinishes,
  generateMoves,
} from "../../src/automove/moves.js";
import { generatePoolFinishes } from "../../src/automove/pool-finishes.js";
import {
  AUX_NONE,
  MOD_BOMB,
  MOD_NONE,
  MOD_POTION,
  MOVE_MON,
  MOVE_SPIRIT,
  FastPosition,
  applyFastMove,
  canUseAction,
  encodeMove,
  moveAux,
  moveModifier,
  moveTo,
  moveType,
} from "../../src/automove/state.js";
import { DEFAULT_GAME_VARIANT } from "../../src/engine/board/config.js";
import { BOARD_CELLS, BOARD_SIZE } from "../../src/engine/board/geometry.js";
import { resetFastPosition } from "./test-helper.js";

type Placement = readonly [row: number, column: number, cell: number];
type GoldenMove = readonly [move: number, key: number];

function index(row: number, column: number): number {
  return row * BOARD_SIZE + column;
}

function mon(kind: number, mana = 0, consumable = 0, color = 0): number {
  return makeMonCell(kind, color, 0, mana, consumable);
}

function packed(placements: readonly Placement[]): FastPosition {
  const cells = new Uint16Array(BOARD_CELLS);
  for (const [row, column, cell] of placements) {
    cells[index(row, column)] = cell;
  }
  const position = new FastPosition();
  resetFastPosition(position, {
    cells,
    squares: fastSquaresForVariant(DEFAULT_GAME_VARIANT),
    whiteScore: 0,
    blackScore: 0,
    active: 0,
    monsMoves: 0,
    manaMoves: 0,
    actionsUsed: 0,
    potions: new Int32Array(COLOR_COUNT),
    firstTurn: false,
  });
  return position;
}

function move(
  from: readonly [number, number],
  to: readonly [number, number],
  key: number,
  modifier = MOD_NONE,
): GoldenMove {
  return [
    encodeMove(
      MOVE_MON,
      index(from[0], from[1]),
      index(to[0], to[1]),
      AUX_NONE,
      modifier,
    ),
    key,
  ];
}

const GOLDEN_CASES = [
  {
    name: "plain mon preserves occupancy, modifier, and own-base ordering",
    placements: [
      [9, 4, mon(KIND_ANGEL)],
      [8, 3, makeConsumableCell(CONS_BOTH)],
      [8, 5, makeManaCell(MANA_WHITE)],
      [9, 5, mon(KIND_DEMON, 0, 0, 1)],
    ] as const,
    expected: [
      move([9, 4], [8, 3], 1 << 14, MOD_BOMB),
      move([9, 4], [8, 3], 1 << 14, MOD_POTION),
      move([9, 4], [8, 4], 0),
      move([9, 4], [9, 3], 0),
      move([9, 4], [10, 4], 0),
    ],
  },
  {
    name: "mana carrier preserves pool, pickup, and distance keys",
    placements: [
      [1, 1, mon(KIND_ANGEL, MANA_WHITE)],
      [0, 1, makeManaCell(MANA_BLACK)],
      [1, 0, makeConsumableCell(CONS_BOTH)],
      [2, 2, mon(KIND_DEMON, 0, 0, 1)],
    ] as const,
    expected: [
      move([1, 1], [0, 0], 2_365_440),
      move([1, 1], [0, 1], 70_656),
      move([1, 1], [0, 2], 2_048),
      move([1, 1], [1, 0], 20_480),
      move([1, 1], [1, 2], 2_048),
      move([1, 1], [2, 0], 2_048),
      move([1, 1], [2, 1], 2_048),
    ],
  },
  {
    name: "consumable carrier preserves fixed-consumable suppression",
    placements: [
      [5, 1, mon(KIND_ANGEL, 0, CONS_POTION)],
      [4, 1, makeConsumableCell(CONS_BOTH)],
      [4, 2, makeConsumableCell(CONS_BOMB)],
      [5, 2, makeManaCell(MANA_WHITE)],
      [6, 2, mon(KIND_DEMON, 0, 0, 1)],
    ] as const,
    expected: [
      move([5, 1], [4, 0], 0),
      move([5, 1], [4, 1], 1 << 14),
      move([5, 1], [5, 0], 0),
      move([5, 1], [6, 0], 0),
      move([5, 1], [6, 1], 0),
    ],
  },
] as const;

describe("specialized packed move generation", () => {
  it("offers both Spirit pickup choices only when the receiving mon is empty", () => {
    const item = makeConsumableCell(CONS_BOTH);
    const drainer = mon(KIND_DRAINER, MANA_WHITE);
    const choices = [MOD_BOMB, MOD_POTION];
    for (const [target, destination, expected] of [
      [item, mon(KIND_ANGEL), choices],
      [mon(KIND_ANGEL), item, choices],
      [item, drainer, [MOD_NONE]],
      [drainer, item, [MOD_NONE]],
      [mon(KIND_DRAINER, 0, CONS_BOMB), makeManaCell(MANA_WHITE), []],
    ] as const) {
      const position = packed([
        [4, 2, mon(KIND_SPIRIT)],
        [4, 4, target],
        [4, 5, destination],
      ]);
      const moves = new Int32Array(MAX_MOVES);
      const count = generateMoves(position, moves);
      const pushes = Array.from(moves.subarray(0, count)).filter(
        (move) =>
          moveType(move) === MOVE_SPIRIT &&
          moveTo(move) === index(4, 4) &&
          moveAux(move) === index(4, 5),
      );
      expect(pushes.map(moveModifier)).toEqual(expected);
    }
  });

  it("needs separate mana for a Drainer pickup and the regular scoring step", () => {
    const moves = new Int32Array(MAX_MOVES);
    const keys = new Int32Array(MAX_MOVES);
    const drainer: Placement = [8, 8, mon(KIND_DRAINER)];
    const pickup: Placement = [9, 9, makeManaCell(MANA_WHITE)];
    const other: Placement = [0, 1, makeManaCell(MANA_WHITE)];
    const spirit: Placement = [7, 7, mon(KIND_SPIRIT)];
    for (const items of [
      [drainer, spirit, pickup],
      [drainer, spirit, pickup, other],
    ]) {
      const position = packed(items);
      resetFastPosition(position, { whiteScore: 3, monsMoves: 3 });
      for (const limit of [5, undefined]) {
        const count = generateFinishes(position, moves, keys, limit);
        expect(count > 0).toBe(items.includes(other));
      }
      const count = generatePoolFinishes(position, moves, keys, index(10, 10));
      expect(count > 0).toBe(items.includes(other));
    }
  });

  it("requires enough steps to deliver separate mana to two pools", () => {
    const position = packed([
      [2, 5, mon(KIND_DRAINER)],
      [2, 2, makeManaCell(MANA_BLACK)],
      [2, 8, makeManaCell(MANA_BLACK)],
    ]);
    const moves = new Int32Array(MAX_MOVES);
    const keys = new Int32Array(MAX_MOVES);
    for (const pool of [index(0, 0), index(0, 10)]) {
      resetFastPosition(position, { whiteScore: 2 });
      expect(generatePoolFinishes(position, moves, keys, pool)).toBe(0);
      resetFastPosition(position, { whiteScore: 3 });
      expect(generatePoolFinishes(position, moves, keys, pool)).toBeGreaterThan(0);
    }
  });

  it("only favors a swap when a different mana can take the regular scoring step", () => {
    const moves = new Int32Array(MAX_MOVES);
    const keys = new Int32Array(MAX_MOVES);
    const swap = move([2, 2], [1, 1], 0)[0];
    const keep = move([2, 2], [2, 1], 0)[0];
    for (const [occupant, canScore] of [
      [mon(KIND_ANGEL, 0, 0, 1), false],
      [mon(KIND_DRAINER, 0, 0, 1), true],
      [0, true],
    ] as const) {
      const position = packed([
        [2, 2, mon(KIND_DRAINER, MANA_BLACK)],
        [4, 2, mon(KIND_SPIRIT)],
        [1, 1, makeManaCell(MANA_WHITE)],
        [0, 9, makeManaCell(MANA_WHITE)],
        [0, 10, occupant],
      ]);
      resetFastPosition(position, { whiteScore: 3, monsMoves: 3 });
      const count = generatePoolFinishes(position, moves, keys, index(0, 0));
      const choices = moves.subarray(0, count);
      expect(choices).toContain(swap);
      expect(choices).toContain(keep);
      const priority = (move: number) => keys[choices.indexOf(move)] ?? 0;
      expect(priority(swap) > priority(keep)).toBe(canScore);
    }
  });

  it("keeps an in-range Spirit push when an equal target appears first", () => {
    const position = packed([
      [0, 8, makeManaCell(MANA_BLACK)],
      [2, 8, makeManaCell(MANA_BLACK)],
      [3, 6, mon(KIND_SPIRIT)],
      [6, 3, makeManaCell(MANA_WHITE)],
    ]);
    resetFastPosition(position, { whiteScore: 4, monsMoves: 4, potions: [1, 0] });
    const moves = new Int32Array(MAX_MOVES);
    const keys = new Int32Array(MAX_MOVES);
    const count = generatePoolFinishes(position, moves, keys, index(0, 10));
    const push = encodeMove(
      MOVE_SPIRIT,
      index(3, 6),
      index(2, 8),
      index(1, 9),
      MOD_NONE,
    );
    expect(moves.subarray(0, count)).toContain(push);
  });

  it("can recover a spent action only after collecting a potion", () => {
    const position = packed([
      [3, 2, mon(KIND_SPIRIT)],
      [5, 4, mon(KIND_ANGEL)],
      [5, 3, makeConsumableCell(CONS_BOTH)],
      [1, 1, makeManaCell(MANA_BLACK)],
    ]);
    resetFastPosition(position, { whiteScore: 3, monsMoves: 3, actionsUsed: 1 });
    const moves = new Int32Array(MAX_MOVES);
    const keys = new Int32Array(MAX_MOVES);
    const pool = index(0, 0);
    const finishes = () =>
      moves.subarray(0, generatePoolFinishes(position, moves, keys, pool));
    const pickup = move([5, 4], [5, 3], 0, MOD_POTION)[0];
    const push = encodeMove(MOVE_SPIRIT, index(3, 2), index(1, 1), pool, MOD_NONE);

    expect(canUseAction(position)).toBe(false);
    expect(finishes()).toContain(pickup);
    expect(finishes()).not.toContain(push);
    expect(applyFastMove(position, pickup)).toBe(-1);
    expect(canUseAction(position)).toBe(true);
    expect(finishes()).toContain(push);
    expect(applyFastMove(position, push)).toBe(0);
    expect(position.potions[0]).toBe(0);
  });

  it.each([
    [6, MANA_WHITE, false, false],
    [9, MANA_WHITE, false, true],
    [9, MANA_WHITE, true, true],
    [9, MANA_BLACK, false, true],
    [9, MANA_BLACK, true, false],
    [9, MANA_SUPER, true, false],
  ] as const)(
    "orders the Drainer boost with Spirit column %i, load %i and separate mana step %s",
    (column, load, separateStep, boost) => {
      const moves = new Int32Array(MAX_MOVES);
      const keys = new Int32Array(MAX_MOVES);
      const step = move([7, 7], [8, 7], 0)[0];
      const placements: Placement[] = [
        [10, column, mon(KIND_SPIRIT)],
        [7, 7, mon(KIND_DRAINER, load)],
        [8, 8, makeManaCell(MANA_WHITE)],
      ];
      if (separateStep) placements.push([9, 10, makeManaCell(MANA_WHITE)]);
      const position = packed(placements);
      resetFastPosition(position, { whiteScore: 3 });
      const priority = (count: number) => {
        const slot = moves.subarray(0, count).indexOf(step);
        expect(slot).toBeGreaterThanOrEqual(0);
        return keys[slot] ?? 0;
      };
      const regular = priority(generateMoves(position, moves, keys));
      const finish = priority(generateFinishes(position, moves, keys));
      expect(finish > regular).toBe(boost);
    },
  );

  it("only favors a last Spirit step if the turn stays open", () => {
    const position = packed([
      [4, 1, mon(KIND_SPIRIT)],
      [1, 1, makeManaCell(MANA_BLACK)],
      [2, 0, makeManaCell(MANA_WHITE)],
      [1, 0, mon(KIND_ANGEL)],
      [2, 1, mon(KIND_DRAINER, MANA_WHITE)],
      [3, 0, mon(KIND_DEMON)],
    ]);
    resetFastPosition(position, { monsMoves: 4 });
    const moves = new Int32Array(MAX_MOVES);
    const keys = new Int32Array(MAX_MOVES);
    const count = generateMoves(position, moves, keys);
    const available = moves.subarray(0, count);
    expect(keys[available.indexOf(move([4, 1], [3, 1], 0)[0])]).toBe(0);
    expect(keys[available.indexOf(move([4, 1], [3, 2], 0)[0])]).toBe(3_200);
  });

  it("orders Spirit approaches by points, remaining steps and action availability", () => {
    const position = packed([
      [6, 4, mon(KIND_SPIRIT)],
      [1, 1, makeManaCell(MANA_BLACK)],
      [8, 8, makeManaCell(MANA_WHITE)],
    ]);
    const moves = new Int32Array(MAX_MOVES);
    const keys = new Int32Array(MAX_MOVES);
    const priorities = () => {
      const count = generateMoves(position, moves, keys);
      const available = moves.subarray(0, count);
      return [move([6, 4], [5, 3], 0), move([6, 4], [7, 5], 0)].map(
        ([step]) => keys[available.indexOf(step)],
      );
    };

    expect(priorities()).toEqual([3_200, 0]);
    resetFastPosition(position, { monsMoves: 3 });
    expect(priorities()).toEqual([0, 3_200]);
    resetFastPosition(position, { actionsUsed: 1 });
    expect(priorities()).toEqual([0, 0]);
    resetFastPosition(position, { potions: [1, 0] });
    expect(priorities()).toEqual([0, 3_200]);
  });

  it.each(GOLDEN_CASES)("$name", ({ placements, expected }) => {
    const moves = new Int32Array(MAX_MOVES);
    const keys = new Int32Array(MAX_MOVES);
    const count = generateMoves(packed(placements), moves, keys);

    expect(
      Array.from({ length: count }, (_, slot) => [moves[slot], keys[slot]]),
    ).toEqual(expected);
  });

  it("suppresses mana starts when a carrier has only raw fixed-consumable starts", () => {
    const fixedConsumables = [
      [4, 4],
      [4, 5],
      [4, 6],
      [5, 4],
      [5, 6],
      [6, 4],
      [6, 5],
      [6, 6],
    ] as const;
    const position = packed([
      [5, 5, mon(KIND_ANGEL, MANA_WHITE)],
      [1, 1, makeManaCell(MANA_WHITE)],
      ...fixedConsumables.map(
        ([row, column]) => [row, column, makeConsumableCell(CONS_BOMB)] as const,
      ),
    ]);
    const moves = new Int32Array(MAX_MOVES);
    const keys = new Int32Array(MAX_MOVES);

    expect(position.freeMana[0]).toBe(1);
    expect(generateMoves(position, moves, keys)).toBe(0);
    expect([...moves.subarray(0, 1)]).toEqual([0]);
    expect([...keys.subarray(0, 1)]).toEqual([0]);
  });
});
