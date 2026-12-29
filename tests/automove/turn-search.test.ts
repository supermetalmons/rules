import { describe, expect, it } from "vitest";

import { i32, MANA_WHITE, cellMana } from "../../src/automove/board.js";
import { moveToInputs, tryLoadPosition } from "../../src/automove/bridge.js";
import { WIN_VALUE } from "../../src/automove/evaluation.js";
import { FastSearcher } from "../../src/automove/search.js";
import { MAX_NONTERMINAL_SCORE } from "../../src/automove/search-tuning.js";
import { PACKED_SELECTION_PROFILES } from "../../src/automove/selector.js";
import { inputArrayFen } from "../../src/engine/codec/input.js";
import {
  AUX_NONE,
  FastPosition,
  MOD_NONE,
  MOVE_MANA,
  encodeMove,
  moveTo,
} from "../../src/automove/state.js";
import { TurnSearch } from "../../src/automove/turn-search.js";
import { location, locationIndex } from "../../src/engine/board/geometry.js";
import { MonsGame } from "../../src/engine/game/mons-game.js";
import {
  Color,
  MonKind,
  createMon,
  manaItem,
  monItem,
  regularMana,
} from "../../src/engine/model/domain.js";
import { Game } from "../../src/entrypoints/mons-rules.js";
import { fastPositionSnapshot, gameWith } from "./test-helper.js";

function square(row: number, column: number) {
  return locationIndex(location(row, column));
}

function manaOnly(nearPool = false) {
  const game = gameWith(
    [
      [location(nearPool ? 1 : 5, 1), manaItem(regularMana(Color.White))],
      [location(5, 9), manaItem(regularMana(Color.Black))],
    ],
    {
      activeColor: Color.White,
      whiteScore: nearPool ? 4 : 0,
      monsMovesCount: 5,
      actionsUsedCount: 1,
    },
  );
  const position = new FastPosition();
  expect(tryLoadPosition(position, game, 40)).toBe(true);
  return position;
}

const FIRST = square(4, 0);
const SECOND = square(4, 1);
const REPLY = square(4, 9);

function evaluate(position: FastPosition) {
  const a = i32(position.manaIndices, 0);
  const b = i32(position.manaIndices, 1);
  const whiteFirst = cellMana(i32(position.cells, a)) === MANA_WHITE;
  const white = whiteFirst ? a : b;
  const black = whiteFirst ? b : a;
  if (black === square(5, 9)) {
    return white === FIRST ? -3000 : white === SECOND ? -2000 : 16000;
  }
  if (position.active === 1) return black === REPLY ? 12000 : 0;
  if (white === FIRST) {
    if (black === square(4, 8)) return -200;
    return black === REPLY ? 250 : 2000;
  }
  if (white === SECOND) return black === REPLY ? 10000 : 0;
  return -25000;
}

const work = { spend: () => true, evaluate, canWin: () => false };

describe("complete-turn planning", () => {
  it("checks both replies and uses the worse follow-up for the original player", () => {
    const root = manaOnly();
    const before = fastPositionSnapshot(root);
    const turns = new TurnSearch();
    const result = turns.select(root, 3, 39_936, work);
    expect(moveTo(result?.move ?? 0)).toBe(SECOND);
    expect(result?.score).toBe(360);
    expect(result?.depth).toBe(1);
    expect(fastPositionSnapshot(root)).toEqual(before);
    expect(turns.select(root, 3, 39_936, work)).toEqual(result);
  });

  it("rejects a line with a winning reply and cannot certify a future win", () => {
    const turns = new TurnSearch();
    const root = manaOnly();
    const favorable = turns.select(root, 3, 39_936, {
      ...work,
      canWin: (position) => position.active === 0,
    });
    expect(moveTo(favorable?.move ?? 0)).toBe(FIRST);
    expect(favorable?.score).toBeLessThanOrEqual(MAX_NONTERMINAL_SCORE);

    const defended = turns.select(root, 3, 39_936, {
      ...work,
      canWin: (position) => position.active === 0 || position.cells[FIRST] !== 0,
    });
    expect(moveTo(defended?.move ?? 0)).toBe(SECOND);
    expect(
      turns.select(root, 3, 39_936, { ...work, canWin: () => true }),
    ).toBeUndefined();
  });

  it("keeps every immediate handoff in reserve until a plan survives", () => {
    const white = manaItem(regularMana(Color.White));
    const game = gameWith(
      [
        [location(2, 2), white],
        [location(2, 8), white],
        [location(8, 2), white],
        [location(8, 8), white],
        [location(5, 9), manaItem(regularMana(Color.Black))],
      ],
      { activeColor: Color.White, monsMovesCount: 5, actionsUsedCount: 1 },
    );
    const root = new FastPosition();
    expect(tryLoadPosition(root, game, 40)).toBe(true);
    const turns = new TurnSearch();
    const last = square(9, 9);
    for (const onlyLastSurvives of [false, true]) {
      let checked = 0;
      const result = turns.select(root, 3, 39_936, {
        ...work,
        evaluate: () => 0,
        canWin: (position) => {
          if (position.active === 0) return true;
          checked++;
          return onlyLastSurvives && position.cells[last] === 0;
        },
      });
      expect(checked).toBe(onlyLastSurvives ? 32 : 20);
      expect(moveTo(result?.move ?? 0)).toBe(onlyLastSurvives ? last : square(1, 1));
    }
  });

  it.each([0, 10])("checks the open pool first when column %i is blocked", (col) => {
    const white = manaItem(regularMana(Color.White));
    const game = gameWith(
      [
        [location(7, 3), white],
        [location(7, 7), white],
        [location(6, 5), monItem(createMon(MonKind.Drainer, Color.White, 0))],
        [location(4, 5), monItem(createMon(MonKind.Drainer, Color.Black, 0))],
        [location(10, col), monItem(createMon(MonKind.Demon, Color.Black, 0))],
      ],
      { activeColor: Color.White, monsMovesCount: 5, actionsUsedCount: 1 },
    );
    const root = new FastPosition();
    expect(tryLoadPosition(root, game, 40)).toBe(true);
    const before = fastPositionSnapshot(root);
    let checked: number[] | undefined;
    new TurnSearch().select(root, 40, 39_936, {
      spend: () => !checked,
      evaluate: () => 0,
      canWin: (position) => {
        checked = Array.from(position.manaIndices).slice(0, position.manaCount);
        return false;
      },
    });
    expect(checked).toContain(square(8, col === 0 ? 8 : 2));
    expect(fastPositionSnapshot(root)).toEqual(before);
  });

  it("keeps distinct first moves when their final scores share a band", () => {
    const game = gameWith(
      [
        [location(4, 2), monItem(createMon(MonKind.Angel, Color.White, 0))],
        [location(7, 2), manaItem(regularMana(Color.White))],
        [location(1, 8), manaItem(regularMana(Color.Black))],
      ],
      { activeColor: Color.White, monsMovesCount: 4 },
    );
    const root = new FastPosition();
    expect(tryLoadPosition(root, game, 40)).toBe(true);
    const before = fastPositionSnapshot(root);
    const turns = new TurnSearch();
    for (const defense of [square(5, 3), square(3, 3)]) {
      const result = turns.select(root, 3, 39_936, {
        ...work,
        evaluate: () => 0,
        canWin: (position, _depth, reply) => {
          if (position.active === 0) return true;
          expect(reply).toBe(true);
          return position.cells[defense] === 0;
        },
      });
      expect(moveTo(result?.move ?? 0)).toBe(defense);
      expect(result?.depth).toBe(2);
      expect(fastPositionSnapshot(root)).toEqual(before);
    }
  });

  it("rechecks a winning reply when another plan blocks its destination", () => {
    const game = gameWith(
      [
        [location(1, 0), monItem(createMon(MonKind.Demon, Color.White, 0))],
        [location(7, 3), manaItem(regularMana(Color.White))],
        [location(0, 1), manaItem(regularMana(Color.Black))],
      ],
      {
        activeColor: Color.White,
        monsMovesCount: 4,
        actionsUsedCount: 1,
        blackScore: 4,
      },
    );
    const root = new FastPosition();
    expect(tryLoadPosition(root, game, 40)).toBe(true);
    const before = fastPositionSnapshot(root);
    const pool = square(0, 0);
    const winningStep = encodeMove(MOVE_MANA, square(0, 1), pool, AUX_NONE, MOD_NONE);
    const turns = new TurnSearch();
    for (let attempt = 0; attempt < 2; attempt++) {
      let searches = 0;
      const choice = turns.select(root, 40, 39_936, {
        spend: () => true,
        evaluate: (position) => (position.cells[pool] ? 2_000 : 0),
        canWin: (position, _depth, reply) => {
          if (!reply) return true;
          if (position.cells[pool]) return false;
          searches++;
          turns.rememberReply(Int32Array.of(0, winningStep), 2);
          return true;
        },
      });
      expect(searches).toBe(1);
      expect(moveTo(choice?.move ?? 0)).toBe(pool);
      expect(fastPositionSnapshot(root)).toEqual(before);
    }
  });

  it("prefers completed comparisons and replaces only a refuted fallback", () => {
    const root = manaOnly();
    const turns = new TurnSearch();
    const fallback = turns.select(root, 3, 39_936, {
      ...work,
      canWin: (position) => position.active === 0,
    })?.move;
    if (!fallback) throw new Error("expected a tactical move");
    expect(moveTo(fallback)).toBe(FIRST);

    function interruptAfter(completed: number, tacticalMove: number) {
      let candidates = 0;
      let expired = false;
      return turns.select(root, 3, 39_936, {
        ...work,
        fallback: tacticalMove,
        spend: () => !expired,
        canWin: (position) => {
          if (position.active === 1) {
            if (position.cells[FIRST] !== 0) return true;
            candidates++;
          } else if (candidates > completed) expired = true;
          return false;
        },
      });
    }

    const backup = interruptAfter(0, fallback);
    expect(moveTo(backup?.move ?? 0)).toBe(SECOND);
    expect(backup?.score).toBe(2_000);
    expect(interruptAfter(0, backup?.move ?? 0)).toBeUndefined();
    expect(interruptAfter(1, fallback)).toEqual({ ...backup, score: 360 });
  });

  it("keeps completed comparisons when interrupted before the next reply search", () => {
    const root = manaOnly();
    const turns = new TurnSearch();
    for (const limit of [0, 1, 2]) {
      let plans = 0;
      const result = turns.select(root, 3, 39_936, {
        ...work,
        spend: () => plans <= limit,
        canWin: (position) => {
          if (position.active === 1) plans++;
          return false;
        },
      });
      if (limit === 0) expect(result).toBeUndefined();
      else expect(moveTo(result?.move ?? 0)).toBe(limit === 1 ? FIRST : SECOND);
    }
  });

  it.each([
    {
      fen: "4 2 w 1 0 5 0 1 13 n07e0xn03/xxmn10/n11/n01y0xd0xa0xn02xxmxxmn03/n03s0xn01xxmn05/n02xxMn08/n07xxMn03/n11/n06A0xxxMn03/n05S0xY0xn04/D0xn01E0xn08",
      check: 6,
      defense: "l5,2;l6,3",
      fallback: "l8,7;l8,8",
      reply: [
        "l4,3;l4,4",
        "l4,4;l5,4",
        "l5,4;l6,5",
        "l6,5;l6,6",
        "l6,6;l8,8;l9,9",
        "l6,6;l7,7",
        "l7,7;l9,9;l10,10",
        "l1,0;l0,0",
      ],
    },
    {
      fen: "1 2 b 1 0 5 1 0 10 n02s0xn02d1xn02xxmn02/n02xxmn08/n02y0xn08/n04a0xn06/n03xxmn01xxmn02e0xn02/n09S0xn01/n03xxMn01xxMn05/n04xxMn03xxMn02/n08D0mn02/n06Y0xn04/n03E2xA0xn06",
      check: 6,
      defense: "l0,8;l1,7",
      fallback: "l1,2;l0,1",
      reply: [
        "l5,9;l4,9",
        "l4,9;l3,8",
        "l3,8;l2,8",
        "l2,8;l0,8;l0,9",
        "l2,8;l0,9;l0,10",
        "l8,8;l9,9",
        "l9,9;l10,10",
      ],
    },
    {
      fen: "2 3 w 1 0 5 0 0 13 n05d1xn01e0xn03/n09D0xn01/n03xxmn05xxmn01/n03y0xn07/n05xxmn05/n06a0xn03xxQ/n03s0xS0xxxMn05/n04xxMn02xxMn03/n02xxMn08/n08E0xxxMn01/n04A1xn02Y0xn03",
      check: 6,
      defense: "l8,2;l7,3",
      fallback: "l9,9;l10,10",
      reply: [
        "l5,6;l4,7",
        "l4,7;l3,8",
        "l3,8;l4,9",
        "l4,9;l5,10;mp",
        "l6,3;l8,2;l9,1",
        "l6,3;l7,2",
        "l7,2;l9,1;l10,0",
      ],
    },
    {
      fen: "0 3 w 1 0 5 0 0 9 d0xn10/n02y0xn08/n01xxmn09/n05s0xn01xxmn03/e0xn02A0xa0xxxmn01xxmn03/xxQn09Y0B/n05xxMn01xxMn03/n02xxMn01S0xn06/n02xxMn05xxMn02/n03E0xn07/n05D1xn05",
      check: 7,
      defense: "l8,8;l7,9",
      fallback: "l7,2;l8,1",
      reply: [
        "l4,0;l5,0;mp",
        "l3,5;l4,6",
        "l4,6;l5,6",
        "l5,6;l6,6",
        "l6,6;l8,8;l9,9",
        "l6,6;l7,7",
        "l7,7;l9,9;l10,10",
      ],
    },
  ])(
    "keeps $defense instead of a refuted handoff at timeout check $check",
    ({ fen, check, defense, fallback, reply }) => {
      const game = MonsGame.fromFen(fen, false);
      const searcher = new FastSearcher();
      if (!game || !tryLoadPosition(searcher.root, game, 40))
        throw new Error("defense fixture must load");
      const { limits, weights } = PACKED_SELECTION_PROFILES.fast;
      const full = searcher.search(limits, () => false, weights);
      expect(inputArrayFen(moveToInputs(full.move))).toBe(defense);
      let checks = 0;
      const result = searcher.search(limits, () => ++checks === check, weights);
      expect(result.nodes).toBe(check * 2_048);
      expect(result.score).toBeLessThanOrEqual(MAX_NONTERMINAL_SCORE);
      const selected = inputArrayFen(moveToInputs(result.move));
      expect(selected).toBe(defense);

      for (const move of [fallback, selected]) {
        const replay = Game.fromFen(fen);
        if (!replay) throw new Error("defense fixture must parse");
        expect(replay.playFen(move).kind).toBe("complete");
        const opponent = replay.activeColor;
        const turn = replay.turnNumber;
        for (const input of reply) {
          if (replay.playFen(input).kind !== "complete") break;
        }
        expect(replay.turnNumber).toBe(turn);
        expect(replay.winner).toBe(move === fallback ? opponent : undefined);
      }
    },
  );

  it("reserves the terminal band for an applied win before handoff", () => {
    const turns = new TurnSearch();
    const result = turns.select(manaOnly(true), 3, 39_936, work);
    expect(result?.score).toBe(WIN_VALUE);
    expect(moveTo(result?.move ?? 0)).toBe(square(0, 0));
    turns.select(manaOnly(), 3, 39_936, work);
    expect(result?.score).toBe(WIN_VALUE);
  });

  it("matches both key words and starts a fresh set for each pass", () => {
    const turns = new TurnSearch();
    turns.beginPass();
    expect(turns.repeated(0, 0)).toBe(false);
    expect(turns.repeated(0, 0)).toBe(true);
    expect(turns.repeated(1 << 16, 0)).toBe(false);
    expect(turns.repeated(1 << 16, 1 << 16)).toBe(false);
    turns.beginPass();
    expect(turns.repeated(1 << 16, 1 << 16)).toBe(false);
  });

  it("does not restart after a deadline at the tactical work limit", () => {
    const searcher = new FastSearcher();
    const game = new MonsGame();
    expect(tryLoadPosition(searcher.root, game, 40)).toBe(true);
    searcher.search({ maxDepth: 2, maxNodes: 32_768 }, () => false);
    let checks = 0;
    const result = searcher.search(
      { maxDepth: 40, maxNodes: 32_768 },
      () => ++checks === 2,
    );
    expect(checks).toBe(2);
    expect(result.nodes).toBe(4096);
    expect(result.supported).toBe(true);
    expect(game.fork().processInput(moveToInputs(result.move), false, false).kind).toBe(
      "events",
    );
  });
});
