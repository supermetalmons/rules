import { describe, expect, it, vi } from "vitest";

import { FAST_WORKSPACE_ALLOCATION_FAILED } from "../../src/automove/allocation.js";
import { moveToInputs } from "../../src/automove/bridge.js";
import {
  DEFAULT_WEIGHTS,
  NORMAL_WEIGHTS,
} from "../../src/automove/evaluation-weights.js";
import { FastSearcher } from "../../src/automove/search.js";
import {
  deterministicLegalFallback,
  suggestMove,
} from "../../src/automove/suggestion.js";
import { ALL_GAME_VARIANTS, GameVariant } from "../../src/engine/board/config.js";
import { inputArrayFen, parseInputArrayFen } from "../../src/engine/codec/input.js";
import { MonsGame } from "../../src/engine/game/mons-game.js";
import { MAX_INPUTS_PER_MOVE } from "../../src/engine/model/domain.js";

const BOMB_DEMON_FEN =
  "0 0 b 0 1 5 0 0 2 y0xn10/n11/n02S0xn08/n11/n11/n02A0xE0xn01d0Bn05/n11/n11/n11/n11/n11";

function suggestionFen(suggestion: ReturnType<typeof suggestMove>): string {
  if (!suggestion) throw new Error("Expected a legal suggestion");
  return inputArrayFen(suggestion.inputs);
}

function expectLegalSourcePure(
  game: MonsGame,
  preference: "fast" | "normal" | "pro",
): string {
  const sourceFen = game.fen();
  const sourceHistory = [...game.takebackFens];
  const sourceTracking = [...game.verboseTrackingEntities];
  const suggestion = suggestMove(game, preference, () => 0);

  if (!suggestion) throw new Error(`Expected a ${preference} suggestion`);
  const inputs = parseInputArrayFen(inputArrayFen(suggestion.inputs));
  expect(inputs, preference).toBeDefined();
  expect(inputs?.length, preference).toBeLessThanOrEqual(MAX_INPUTS_PER_MOVE);
  if (inputs !== undefined) {
    expect(game.fork().processInput(inputs), preference).toEqual({
      kind: "events",
      events: suggestion.events,
    });
  }
  expect(game.fen(), preference).toBe(sourceFen);
  expect(game.takebackFens, preference).toEqual(sourceHistory);
  expect(game.verboseTrackingEntities, preference).toEqual(sourceTracking);
  return inputArrayFen(suggestion.inputs);
}

function playLine(game: MonsGame, moves: readonly string[]): MonsGame {
  const replay = game.fork();
  for (const move of moves) {
    const inputs = parseInputArrayFen(move);
    if (!inputs) throw new Error(`unexpected move ${move}`);
    expect(replay.processInput(inputs).kind, move).toBe("events");
  }
  return replay;
}

describe("packed automove suggestion", () => {
  it.each([
    {
      route: "a Drainer exchange after a selective search",
      fen: "2 3 b 0 0 1 0 0 16 n11/n02d0mn08/xxmn01y0xn01a0xn06/n03S0xn02xxmn04/n01E0xn03xxms0xn04/n02D0xA0xn07/n03xxMn07/n04xxMn06/n11/n08xxMe0xn01/n07Y0xn03",
    },
    {
      route: "a three-point delivery with a dropped mana step",
      fen: "3 2 b 1 0 0 0 0 14 n11/n01D0xn06xxmn02/n08xxmn02/n03xxmn02s0xe0xn03/n04a0xn06/n01y0xn01S0xn07/n03d0mn01xxMn05/n06xxMn04/n08xxMn02/n03E0xn07/n01xxMn02A1xn02Y0xn03",
    },
    {
      route: "a Mystic clearing the Drainer's approach",
      fen: "4 0 w 0 0 0 0 0 17 n02xxmn01s1xn06/n01xxmn02E0xn03xxmn02/n08xxmn02/n06d0xn04/n05a0xn05/n05xxUn01e0xn03/n06xxMn04/n04xxMn03Y0xn02/n11/n06y0xn01xxMn02/n04A0xD0xS1xn04",
    },
    {
      route: "a Spirit boost with too few steps for a potion detour",
      fen: "1 3 b 0 0 0 0 0 14 n03y0xn07/n06e0xn04/n08xxmn02/n03s0xn03xxmn03/n03xxma0xd0mn05/E0xn04xxUn04xxQ/n03xxMA0xn06/n05S0xxxMY0xn03/n08xxMn02/n11/D0xn10",
    },
    {
      route: "an exchange of two friendly mana beside a pool",
      fen: "3 4 w 0 0 2 0 0 13 n02y0xn02d1xn05/n08xxmn02/n04s0xn06/n11/n04a0xn02xxmn03/n06xxMn03e0x/n07xxMn03/n05Y0xn05/n01xxMn02A0xn02S0xn03/n01D0Mn09/n03E0xn07",
    },
    {
      route: "a Spirit assist and a push off an occupied pool",
      fen: "3 3 w 0 0 0 1 1 21 n11/n08xxmn02/n04d0xn06/n04a0xn03Y0xn02/n03xxmn01y0xxxmn04/n04xxMn06/n04s0xn06/n04xxMn06/n06A0xD0MxxMn02/n07S0xn03/n03E0xn06e0x",
    },
    {
      route: "Spirit pushes at two pools without a Drainer delivery",
      fen: "2 3 w 0 0 0 2 0 13 n03y0xn02a0xn04/n11/n02xxmn08/n04xxmn01xxmn04/n01E0xn03xxms0xd0Mn03/n10e0x/n04S0xn06/n03xxMn07/n02xxMn02A0xn05/n11/n07Y1xn02D0x",
    },
    {
      route: "an open path beside a blocker with the last action saved for a boost",
      fen: "3 1 w 0 0 0 0 0 13 n11/n08xxme0xn01/n11/n07d0Un03/n02y0xxxms0xn01a0xn04/n05D0xn01xxmn02xxQ/n04S0xxxMn01xxMn03/n11/n01E0xxxMxxMn03Y0xn03/n11/n04A0xn06",
    },
    {
      route: "a pickup the Spirit can reach with the remaining steps",
      fen: "4 3 b 0 0 0 0 0 20 n11/n01E0xS0xn02s0xn01e0xn02xxm/n02xxmn01a0xn06/n06xxmn04/n07y0xn03/n04d0xn02Y0xn03/n05xxMn05/n11/n03xxMA0xn03xxMn02/n11/D0xn10",
    },
    {
      route: "a push on the opposing carrier without an unnecessary potion",
      fen: "3 2 w 0 0 0 1 0 11 n10e0x/n01d0my0xn05xxmn02/n11/n03xxmn01s0xxxmn04/n05a0xn04Y0x/xxQn02A0xn07/n05xxMn01xxMn03/n04xxMn02S0xn03/n03xxMn07/n11/n03E0xn01D1xn05",
    },
    {
      route: "a sideways push around a blocked pickup",
      fen: "4 2 w 0 0 0 0 0 19 n04s1xn02e0xn03/n08d0mn02/n04a0xn01xxmn01xxmn02/n11/n07xxmn03/n11/n05xxMn05/n06xxMn04/n02xxMn02Y0xn05/n01y0xn02S0xn06/D0xn02E1xA0xn06",
    },
    {
      route: "an exchange beside the pool before scoring either friendly mana",
      fen: "3 4 w 0 0 0 0 0 15 n03y0xn03e0xn03/n11/n09xxmn01/n11/n11/n04a0xd0xxxmn04/n04s0xxxMn01xxMn01Y0xn01/n05A0xn01S0xn03/xxMD0Mn09/n11/n03E0xn07",
    },
    {
      route: "a Spirit moving into range before the Drainer starts walking",
      fen: "4 2 w 0 0 0 1 0 15 n06a0xn02xxmn01/n11/n02y0xn08/n03d0Mn03e0xn03/n05xxmn01xxmn03/E0xn10/n05xxMn05/n05s0xn05/n04A0xn01xxMn01Y0xn02/n03S0xn04D0xn02/n11",
    },
    {
      route: "a final Spirit step that reaches both the ally on the pool and the mana",
      fen: "3 3 b 0 0 0 0 1 16 n03y1xn06d0x/n11/n05a0xn02xxmn02/n01E0xxxmn01xxmn01s0xn04/n05xxmn05/n11/n04xxMn06/n11/n05A0xS0xn01xxMn02/n01D0xn08Y0x/n09xxMe0x",
    },
    {
      route: "a supermana delivery that leaves two pushes for the last point",
      fen: "2 2 w 0 0 0 1 0 15 d0xn10/n11/n07xxmn03/n03a0xn07/n04E0xn02xxmn03/n02y0xn01xxmn06/n03s0xn01xxMn01xxMn03/n02xxMD0UY0xS0xn05/n04e0xn06/n11/n04A1xn06",
    },
    {
      route: "a potion that restores the Spirit's spent action",
      fen: "3 4 w 1 0 1 0 0 13 n06a0xn04/n02y0xn03d0xn04/n05e0xs0xxxmn03/n11/n03xxmn01xxmn05/xxQn09xxQ/n06A0xn02S0xn01/n04xxMn01Y0xn04/n08xxMn02/n02E0xn06xxMn01/n10D0x",
    },
    {
      route: "forcing the opposing Drainer to drop mana three steps from a pool",
      fen: "4 3 w 0 0 1 0 0 29 n03y0xn07/n11/n11/n03xxmn07/n09e0xn01/n03s0xxxmn04S0xn01/n04E0xn02a0xxxMn02/n02xxMn05d0Mn02/n09D0xn01/n10Y0x/n04A0xn06",
    },
    {
      route: "setting up an exchange around a blocked approach in game 446",
      fen: "3 3 w 0 0 0 0 0 21 n04s1xn02e0xn03/n05a0xn05/n01d0mn09/xxmn04Y0xn05/n11/n11/n09xxMn01/n08xxMn02/n04xxMn06/n09y0xD0M/n03E0xA1xn01S0xn04 9",
    },
    {
      route: "clearing the pool with the Spirit in game 1128 with colors reversed",
      fen: "4 0 w 0 0 1 1 0 21 n05d1xn02xxmn01Y0x/n08xxmn02/n05xxmn03e0xn01/n08xxmn02/n03xxmn07/n04a0xn06/n03xxMn07/n11/n04S0xn06/n03xxMn01D0xn05/s0xn02E0xA0xn04xxMy0x",
    },
    {
      route: "saving the regular mana step in game 1398 with colors reversed",
      fen: "3 2 b 0 0 1 0 2 14 n01xxmn01y0xn03e0xn03/n04s0xn06/n01xxmn01E0xn07/n04a0xn01xxmn04/n03d0xn01xxmn01xxmn03/n03xxMn07/n11/n08Y0xn02/n06S0xxxMn03/n11/n04A0xn05D0x",
    },
    ...["l5,4;l5,3", "l5,4;l6,4", "l5,4;l6,5", "l9,7;l8,6", "l9,7;l9,6"].map(
      (step) => ({
        route: `a forced exchange after ${step}`,
        fen: "4 3 w 0 0 0 0 0 15 n11/n02y0xn01xxms0xn02xxmn02/n11/n06xxmn04/n11/n04E0xn01a0xxxmn02e0x/n03xxMn07/n02A0xd0Mn07/n03D0xn07/n05S0xn01Y0xn03/n11",
        step,
      }),
    ),
  ])(
    "wins this turn via $route",
    (fixture) => {
      for (const mode of ["fast", "normal", "pro"] as const) {
        let game = MonsGame.fromFen(fixture.fen, false);
        if (!game) throw new Error("winning position must parse");
        if ("step" in fixture) game = playLine(game, [fixture.step]);
        const player = game.activeColor;
        while (!game.winnerColor() && game.activeColor === player) {
          game = playLine(game, [expectLegalSourcePure(game, mode)]);
        }
        expect(game.winnerColor(), mode).toBe(player);
      }
    },
    60_000,
  );

  it("protects the same pickup with colors reversed in the game 1398 variation", () => {
    const game = MonsGame.fromFen(
      "3 2 w 1 0 5 0 2 13 n01xxmn01y0xs1xn02e0xn03/n11/n01xxmn09/n03E0xa0xn01xxmn04/n03d0xn01xxmn01xxmn03/n03xxMn07/n11/n06xxMn01Y0xn02/n06S0xn04/n10D0x/n04A0xn06",
      false,
    );
    if (!game) throw new Error("reversed pickup fixture must parse");
    const loss = playLine(game, [
      "l7,6;l8,7",
      "l4,3;l5,3",
      "l5,3;l4,3",
      "l4,3;l3,2",
      "l0,4;l1,4",
      "l1,4;l3,2;l2,2",
      "l1,4;l2,2;l1,1",
      "l1,4;l1,3",
      "l1,3;l1,1;l0,0",
      "l0,1;l0,0",
    ]);
    expect(loss.winnerColor()).toBe("black");
    for (const mode of ["fast", "normal", "pro"] as const) {
      expect(["l5,3;l6,2", "l5,3;l6,3", "l5,3;l6,4"], mode).toContain(
        expectLegalSourcePure(game, mode),
      );
    }
  }, 60_000);

  it("keeps the opponent from delivering two stolen mana in one turn", () => {
    const game = MonsGame.fromFen(
      "1 0 b 1 0 5 0 0 14 n02xxmn08/n03D0ms0xn06/n08xxmn02/n01A0xn05xxmn03/y0xn04xxme0xn04/n04a0xd0Un04xxQ/n03xxMY0xxxMn05/n05S0xn05/n09xxMn01/n02xxMn08/n03E0xn07",
      false,
    );
    if (!game) throw new Error("double delivery fixture must parse");
    const losses = [
      ["l0,1", "l1,1"],
      ["l1,1", "l0,1"],
    ] as const;
    for (const [target, via] of losses) {
      const reply = playLine(game, [
        `l0,2;${target}`,
        "l1,3;l0,2",
        `l0,2;${via}`,
        `${via};l0,0`,
        `l0,0;${target}`,
        `${target};l0,0`,
      ]);
      expect(reply.winnerColor()).toBe("white");
    }
    for (const mode of ["fast", "normal", "pro"] as const) {
      const move = expectLegalSourcePure(game, mode);
      expect(
        losses.map(([target]) => `l0,2;${target}`),
        mode,
      ).not.toContain(move);
    }
  }, 60_000);

  it("prevents a Spirit from pushing a carrier onto a more valuable pickup", () => {
    const game = MonsGame.fromFen(
      "0 3 w 1 0 5 0 0 15 n11/n11/n02xxmn04xxmn03/n02y0xn04xxmn03/n04a0xd0mn05/n06xxMe0xn03/n05D0US0xY0xn03/n03xxMxxMn01A0xn01s0xn02/n01E0xn09/n08xxMn02/n11",
      false,
    );
    if (!game) throw new Error("boosted exchange fixture must parse");
    const loss = playLine(game, [
      "l5,6;l4,7",
      "l4,5;l5,6",
      "l7,8;l5,6;l4,7",
      "l4,7;l3,8",
      "l3,8;l2,9",
      "l2,9;l1,9",
      "l1,9;l0,10",
    ]);
    expect(loss.winnerColor()).toBe("black");
    for (const mode of ["fast", "normal", "pro"] as const) {
      expect(expectLegalSourcePure(game, mode), mode).toBe("l5,6;l4,6");
    }
  }, 60_000);

  it("defends a two-point pickup even when the Spirit can boost the Drainer", () => {
    const game = MonsGame.fromFen(
      "3 1 b 1 0 5 0 0 14 n11/n02y0xn08/n06a0xe0xxxmn02/n06xxmd0Mn03/n03xxmn01xxmn01xxMn03/n11/n04S0xxxMA0xD0xY0xn02/n05s0xn05/n08xxMn02/n11/n03E0xn07",
      false,
    );
    if (!game) throw new Error("pickup fixture must parse");
    for (const [move, pickup] of [
      ["l4,3;l3,2", "l2,8"],
      ["l2,8;l2,9", "l2,9"],
    ] as const) {
      const loss = playLine(game, [
        move,
        "l6,7;l5,6",
        "l6,4;l5,6;l4,7",
        "l4,7;l3,8",
        `l3,8;${pickup}`,
        `${pickup};l1,9`,
        "l1,9;l0,10",
      ]);
      expect(loss.winnerColor()).toBe("white");
    }
    for (const mode of ["fast", "normal", "pro"] as const) {
      expect(expectLegalSourcePure(game, mode), mode).toBe("l2,8;l1,8");
    }
  }, 60_000);

  it("moves exposed mana beyond two Spirit pushes when White has a potion", () => {
    const game = MonsGame.fromFen(
      "3 4 b 1 0 5 1 0 10 d0xn02y0xn07/n11/n05a0xn02xxmn02/n06xxmn04/n04s0xxxmn05/E0xn10/n05xxMn03e0xn01/n04A0xn02S0xn03/n08xxMn02/n11/D0xn06Y0xn03",
      false,
    );
    if (!game) throw new Error("potion fixture must parse");
    const loss = playLine(game, [
      "l2,8;l1,8",
      "l7,7;l6,6",
      "l6,6;l5,6",
      "l5,6;l4,6",
      "l4,6;l3,7",
      "l3,7;l1,8;l1,9",
      "l3,7;l1,9;l0,10",
    ]);
    expect(loss.winnerColor()).toBe("white");
    for (const mode of ["fast", "normal", "pro"] as const) {
      const move = expectLegalSourcePure(game, mode);
      expect(move.startsWith("l2,8;"), mode).toBe(true);
      const to = parseInputArrayFen(move)?.[1];
      if (to?.kind !== "location") throw new Error("expected a mana destination");
      expect(Math.max(to.location.i, 10 - to.location.j), mode).toBeGreaterThan(2);
    }
  }, 60_000);

  it("releases its own mana from a carrier and scores it before handoff", () => {
    const fen =
      "1 4 b 0 0 0 0 0 14 E0xn09d0x/n04s0xn06/n01xxmn03a0xe0xn04/n05y0xn05/n07xxmn03/n11/n03xxMn01xxMn05/n06S0xxxMn03/n05A0xn01xxMn03/n09D0mn01/n07Y0xn03";
    for (const mode of ["fast", "normal", "pro"] as const) {
      const game = MonsGame.fromFen(fen, false);
      if (!game) throw new Error("carrier fixture must parse");
      for (let ply = 0; ply < 7; ply++) {
        expect(game.activeColor, mode).toBe("black");
        const move = expectLegalSourcePure(game, mode);
        const inputs = parseInputArrayFen(move);
        if (!inputs) throw new Error("carrier move must parse");
        if (ply === 6) expect(move, mode).toBe("l9,9;l10,10");
        expect(game.processInput(inputs).kind, mode).toBe("events");
      }
      expect(game.winnerColor(), mode).toBe("black");
    }
  }, 60_000);

  it("keeps loose mana out of a winning Spirit push on the reply", () => {
    const game = MonsGame.fromFen(
      "3 4 w 1 0 5 0 0 13 n03y0xn03e2xn02d0x/n11/n07a0xn03/n04xxms0xxxmn04/n03xxmn07/xxQn09Y0x/n04D0xn06/n04xxMn06/n06E0xn04/n03A0xn04xxMn02/n06S1xn04",
      false,
    );
    if (game === undefined) throw new Error("Spirit fixture must parse");
    const approach = ["l3,5;l4,5", "l4,5;l5,6", "l5,6;l6,5", "l6,5;l7,6", "l7,6;l8,7"];
    for (const target of ["l9,9", "l10,9"]) {
      const reply = playLine(game, [
        `l9,8;${target}`,
        ...approach,
        `l8,7;${target};l10,10`,
      ]);
      expect(reply.winnerColor()).toBe("black");
    }
    for (const mode of ["fast", "normal", "pro"] as const) {
      expect(expectLegalSourcePure(game, mode)).toBe(
        mode === "normal" ? "l7,4;l7,3" : "l7,4;l6,4",
      );
    }
  }, 60_000);

  it.each([
    {
      finish: "steal",
      plies: 6,
      fen: "3 3 w 0 0 0 0 0 11 n06a0xn02xxmn01/n06e0xn04/n05s0xn05/n07xxmn03/n03xxmn01xxmn05/y0xn10/n05d0Mn05/n05S0xn02Y0xn02/n05xxMn02xxMn02/n09D0xn01/n03E0xA0xn06",
    },
    {
      finish: "assist",
      plies: 5,
      fen: "4 4 w 0 0 0 0 0 19 d0xn02y0xn07/n04xxmn06/n11/n09Y0xn01/n08e0xn02/n04s0xn01E0xxxMn02a0x/n07S0xn03/n11/xxMn07D0xn02/n02xxMA0xn07/n11",
    },
  ])(
    "finishes a winning Spirit $finish in $plies moves",
    ({ fen, plies }) => {
      for (const mode of ["fast", "normal", "pro"] as const) {
        const game = MonsGame.fromFen(fen, false);
        if (game === undefined) throw new Error("Spirit fixture must parse");
        for (let ply = 0; ply < plies; ply += 1) {
          expect(game.activeColor).toBe("white");
          const inputs = parseInputArrayFen(expectLegalSourcePure(game, mode));
          if (inputs === undefined) throw new Error("Spirit move must parse");
          expect(game.processInput(inputs).kind).toBe("events");
        }
        expect(game.winnerColor()).toBe("white");
      }
    },
    60_000,
  );

  it("keeps each preference legal and source-pure", () => {
    for (const preference of ["fast", "normal", "pro"] as const) {
      expectLegalSourcePure(new MonsGame(true, GameVariant.Classic), preference);
    }
  }, 60_000);

  it("supports every game variant", () => {
    for (const variant of ALL_GAME_VARIANTS) {
      expectLegalSourcePure(new MonsGame(true, variant), "fast");
    }
  }, 60_000);

  it("uses the packed node ceiling for each preference", () => {
    const search = vi.spyOn(FastSearcher.prototype, "search");
    try {
      for (const preference of ["fast", "normal", "pro"] as const) {
        expectLegalSourcePure(new MonsGame(true, GameVariant.Classic), preference);
      }
      expect(search.mock.calls.map(([limits]) => limits.maxNodes)).toEqual([
        39_936, 184_000, 2_000_000,
      ]);
      expect(
        search.mock.results.map((result) =>
          result.type === "return" ? result.value.nodes : undefined,
        ),
      ).toEqual([39_936, 184_000, 2_000_000]);
      expect(
        search.mock.calls.map(([{ tuning }]) => [
          tuning?.planner,
          tuning?.model,
          tuning?.cacheFutilityUpper,
          tuning?.retainVerifiedChallenger,
        ]),
      ).toEqual([
        ["fast", "base", false, false],
        ["normal", "base", true, false],
        ["pro", "learned-pro", false, true],
      ]);
      expect(search.mock.calls.map(([, , weights]) => weights)).toEqual([
        DEFAULT_WEIGHTS,
        NORMAL_WEIGHTS,
        DEFAULT_WEIGHTS,
      ]);
    } finally {
      search.mockRestore();
    }
  }, 60_000);

  it("uses fresh packed searchers and fixed decisions without WeakRef", () => {
    vi.stubGlobal("WeakRef", undefined);
    const search = vi.spyOn(FastSearcher.prototype, "search");
    try {
      const inputs = (["fast", "normal", "pro"] as const).map((preference) =>
        expectLegalSourcePure(new MonsGame(true, GameVariant.Classic), preference),
      );
      expect(inputs).toEqual(["l10,4;l9,4", "l10,4;l9,4", "l10,4;l9,4"]);
      expect(search).toHaveBeenCalledTimes(3);
      expect(new Set(search.mock.instances).size).toBe(3);
    } finally {
      search.mockRestore();
      vi.unstubAllGlobals();
    }
  }, 60_000);

  it("tries mana after every apparent carrier step fails, even before movement is spent", () => {
    const board =
      "n11/n01xxMn09/n11/n11/n04xxBxxBxxBn04/n04xxBA0MxxBn04/n04xxBxxBxxBn04/n11/n11/n11/n11";
    const fen = `0 0 w 0 0 0 0 0 3 ${board}`;
    const game = MonsGame.fromFen(fen, true);
    if (!game) throw new Error("blocked carrier position must parse");
    expect(suggestionFen(deterministicLegalFallback(game))).toBe("l1,1;l0,0");
    const noMana = MonsGame.fromFen(fen.replace("n01xxMn09", "n11"));
    if (!noMana) throw new Error("empty mana position must parse");
    expect(deterministicLegalFallback(noMana)).toBeUndefined();
    expect(suggestMove(noMana, "fast", () => 0)).toBeUndefined();
    expect(game.fen()).toBe(fen);
  });

  it("keeps mon steps ahead of optional mana but considers both with a spare potion action", () => {
    const board = "n11/n01xxMn09/n11/n11/n06a0xn04/n11/n06S0xn04/n11/n11/n11/n11";
    for (const [steps, expected] of [
      [4, "l6,6;l4,6;l3,5"],
      [5, "l1,1;l0,0"],
    ] as const) {
      const game = MonsGame.fromFen(`0 0 w 1 0 ${steps} 1 0 3 ${board}`);
      if (!game) throw new Error("potion position must parse");
      expect(suggestionFen(deterministicLegalFallback(game))).toBe(expected);
    }
  });

  it("uses the deterministic fallback on timeout", () => {
    let reads = 0;
    const game = new MonsGame(false, GameVariant.Classic);
    const suggestion = suggestMove(game, "normal", () => (reads++ === 0 ? 0 : 1_000));

    expect(suggestionFen(suggestion)).toBe("l10,3;l9,2");
    expect(suggestion?.events.length).toBeGreaterThan(0);
    expect(game.fen()).toBe(new MonsGame(false, GameVariant.Classic).fen());
  });

  it("retains partial search results after a cooperative timeout", () => {
    const originalSearch = Reflect.get(FastSearcher.prototype, "search");
    const partialInputFens: string[] = [];
    let now = 0;
    let searchEntries = 0;
    const search = vi
      .spyOn(FastSearcher.prototype, "search")
      .mockImplementation(function (
        this: FastSearcher,
        ...args: Parameters<FastSearcher["search"]>
      ) {
        searchEntries += 1;
        const [limits, checkTimeout, weights] = args;
        let advanced = false;
        const outcome = originalSearch.call(
          this,
          limits,
          () => {
            if (!advanced) {
              advanced = true;
              now = 1_000;
            }
            return checkTimeout();
          },
          weights,
        );
        partialInputFens.push(inputArrayFen(moveToInputs(outcome.move)));
        return outcome;
      });
    try {
      for (const preference of ["fast", "normal", "pro"] as const) {
        now = 0;
        const game = new MonsGame(true, GameVariant.Classic);
        const fallback = suggestionFen(deterministicLegalFallback(game));
        const suggestion = suggestMove(game, preference, () => now);
        expect(suggestionFen(suggestion)).toBe(
          partialInputFens[partialInputFens.length - 1],
        );
        expect(suggestionFen(suggestion)).not.toBe(fallback);
      }
      expect(searchEntries).toBe(3);
      expect(partialInputFens.every((inputFen) => inputFen.length > 0)).toBe(true);
    } finally {
      search.mockRestore();
    }
  });

  it("uses the supported search result when bomb-fainted Demon replies are reachable", () => {
    const game = MonsGame.fromFen(BOMB_DEMON_FEN, true);
    expect(game).toBeDefined();
    if (game === undefined) return;
    const search = vi.spyOn(FastSearcher.prototype, "search");
    try {
      const suggestion = suggestMove(game, "pro", () => 0);
      expect(search).toHaveBeenCalledTimes(1);
      const result = search.mock.results[0];
      expect(result?.type).toBe("return");
      if (result?.type !== "return") return;
      expect(result.value.supported).toBe(true);
      expect(suggestionFen(suggestion)).toBe(
        inputArrayFen(moveToInputs(result.value.move)),
      );
    } finally {
      search.mockRestore();
    }
  }, 15_000);

  it("uses the deterministic fallback on workspace allocation failure", () => {
    const search = vi.spyOn(FastSearcher.prototype, "search").mockImplementation(() => {
      throw FAST_WORKSPACE_ALLOCATION_FAILED;
    });
    try {
      const game = new MonsGame(true, GameVariant.Classic);
      const expected = suggestionFen(deterministicLegalFallback(game));
      expect(suggestionFen(suggestMove(game, "fast", () => 0))).toBe(expected);
    } finally {
      search.mockRestore();
    }
  });

  it.each([
    ["fast", "Uint16Array", 1 << 20],
    ["fast", "Int32Array", 4 * 39_936],
    ["normal", "Uint32Array", 1 << 20],
    ["normal", "Int32Array", 4 * 184_000],
    ["pro", "Int32Array", 4 * (1 << 20)],
    ["fast", "Int32Array", 4096 * 100],
    ["fast", "Int32Array", 3 * 16_384],
  ] as const)("falls back when %s cannot allocate %s(%i)", (mode, type, capacity) => {
    const game = new MonsGame(true, GameVariant.Classic);
    const expected = suggestionFen(deterministicLegalFallback(game));
    let failedAllocations = 0;
    const failingArray = new Proxy(globalThis[type], {
      construct(target, args) {
        if (args[0] === capacity) {
          failedAllocations += 1;
          throw new RangeError("synthetic workspace allocation");
        }
        return Reflect.construct(target, args);
      },
    });
    vi.stubGlobal("WeakRef", undefined);
    vi.stubGlobal(type, failingArray);
    try {
      expect(suggestionFen(suggestMove(game, mode, () => 0))).toBe(expected);
      expect(failedAllocations).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("does not hide non-allocation search failures", () => {
    const failure = new RangeError("synthetic search invariant");
    const search = vi.spyOn(FastSearcher.prototype, "search").mockImplementation(() => {
      throw failure;
    });
    try {
      expect(() =>
        suggestMove(new MonsGame(true, GameVariant.Classic), "fast", () => 0),
      ).toThrow(failure);
    } finally {
      search.mockRestore();
    }
  });

  it("finds the first completion at counter capacity", () => {
    const fields = new MonsGame(false, GameVariant.Classic).fen().split(" ");
    fields[8] = String(Number.MAX_SAFE_INTEGER - 1);
    const game = MonsGame.fromFen(fields.join(" "), false);
    expect(game).toBeDefined();
    if (game === undefined) return;
    const opening = parseInputArrayFen("l7,4;l6,4");
    expect(opening).toBeDefined();
    if (opening === undefined) return;
    expect(game.processInput(opening).kind).toBe("events");

    const fallback = deterministicLegalFallback(game);
    expect(suggestionFen(fallback)).toBe("l0,3;l0,2");
    expect(game.fork().processInput(fallback?.inputs ?? []).kind).toBe("events");
  });

  it("rejects non-finite injected clock values", () => {
    expect(() =>
      suggestMove(new MonsGame(true, GameVariant.Classic), "fast", () => NaN),
    ).toThrow("automove clock must return a finite number");
  });
});
