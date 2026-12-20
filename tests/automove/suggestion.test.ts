import { describe, expect, it, vi } from "vitest";

import { FAST_WORKSPACE_ALLOCATION_FAILED } from "../../src/automove/allocation.js";
import { moveToInputs } from "../../src/automove/bridge.js";
import {
  DEFAULT_WEIGHTS,
  LEARNED_PRO_WEIGHTS,
  NORMAL_WEIGHTS,
} from "../../src/automove/evaluation-weights.js";
import { FastSearcher } from "../../src/automove/search.js";
import {
  deterministicLegalFallbackInputs,
  suggestMove,
} from "../../src/automove/suggestion.js";
import { ALL_GAME_VARIANTS, GameVariant } from "../../src/engine/board/config.js";
import { inputArrayFen, parseInputArrayFen } from "../../src/engine/codec/input.js";
import { MonsGame } from "../../src/engine/game/mons-game.js";
import { MAX_INPUTS_PER_MOVE } from "../../src/engine/model/domain.js";

const BOMB_DEMON_FEN =
  "0 0 b 0 1 5 0 0 2 y0xn10/n11/n02S0xn08/n11/n11/n02A0xE0xn01d0Bn05/n11/n11/n11/n11/n11";

function expectLegalSourcePure(
  game: MonsGame,
  preference: "fast" | "normal" | "pro",
): string {
  const sourceFen = game.fen();
  const sourceHistory = [...game.takebackFens];
  const sourceTracking = [...game.verboseTrackingEntities];
  const suggestion = suggestMove(game, preference, () => 0);

  expect(suggestion.output.kind, preference).toBe("events");
  const inputs = parseInputArrayFen(suggestion.inputFen);
  expect(inputs, preference).toBeDefined();
  expect(inputs?.length, preference).toBeLessThanOrEqual(MAX_INPUTS_PER_MOVE);
  if (inputs !== undefined) {
    expect(game.fork().processInput(inputs, false, false), preference).toEqual(
      suggestion.output,
    );
  }
  expect(game.fen(), preference).toBe(sourceFen);
  expect(game.takebackFens, preference).toEqual(sourceHistory);
  expect(game.verboseTrackingEntities, preference).toEqual(sourceTracking);
  return suggestion.inputFen;
}

describe("packed automove suggestion", () => {
  it("keeps loose mana out of a winning Spirit push on the reply", () => {
    const game = MonsGame.fromFen(
      "3 4 w 1 0 5 0 0 13 n03y0xn03e2xn02d0x/n11/n07a0xn03/n04xxms0xxxmn04/n03xxmn07/xxQn09Y0x/n04D0xn06/n04xxMn06/n06E0xn04/n03A0xn04xxMn02/n06S1xn04",
      false,
    );
    if (game === undefined) throw new Error("Spirit fixture must parse");
    const approach = ["l3,5;l4,5", "l4,5;l5,6", "l5,6;l6,5", "l6,5;l7,6", "l7,6;l8,7"];
    for (const target of ["l9,9", "l10,9"]) {
      const reply = game.fork();
      for (const move of [`l9,8;${target}`, ...approach, `l8,7;${target};l10,10`]) {
        const inputs = parseInputArrayFen(move);
        if (inputs === undefined) throw new Error("Spirit reply must parse");
        expect(reply.processInput(inputs, false, false).kind).toBe("events");
      }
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
          expect(game.processInput(inputs, false, false).kind).toBe("events");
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
      expect(search.mock.calls.map(([, , weights]) => weights)).toEqual([
        DEFAULT_WEIGHTS,
        NORMAL_WEIGHTS,
        LEARNED_PRO_WEIGHTS,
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
      expect(inputs).toEqual(["l10,5;l9,4", "l10,5;l9,4", "l10,5;l9,5"]);
      expect(search).toHaveBeenCalledTimes(3);
      expect(new Set(search.mock.instances).size).toBe(3);
    } finally {
      search.mockRestore();
      vi.unstubAllGlobals();
    }
  }, 60_000);

  it("uses the deterministic fallback on timeout", () => {
    let reads = 0;
    const game = new MonsGame(false, GameVariant.Classic);
    const suggestion = suggestMove(game, "normal", () => (reads++ === 0 ? 0 : 1_000));

    expect(suggestion.inputFen).toBe("l10,3;l9,2");
    expect(suggestion.output.kind).toBe("events");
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
        const fallback = inputArrayFen(deterministicLegalFallbackInputs(game));
        const suggestion = suggestMove(game, preference, () => now);
        expect(suggestion.inputFen).toBe(partialInputFens[partialInputFens.length - 1]);
        expect(suggestion.inputFen).not.toBe(fallback);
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
      expect(suggestion.inputFen).toBe(inputArrayFen(moveToInputs(result.value.move)));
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
      const expected = inputArrayFen(deterministicLegalFallbackInputs(game));
      expect(suggestMove(game, "fast", () => 0).inputFen).toBe(expected);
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
  ] as const)("falls back when %s cannot allocate %s(%i)", (mode, type, capacity) => {
    const game = new MonsGame(true, GameVariant.Classic);
    const expected = inputArrayFen(deterministicLegalFallbackInputs(game));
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
      expect(suggestMove(game, mode, () => 0).inputFen).toBe(expected);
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
    expect(game.processInput(opening, false, false).kind).toBe("events");

    const fallback = deterministicLegalFallbackInputs(game);
    expect(inputArrayFen(fallback)).toBe("l0,3;l0,2");
    expect(game.fork().processInput(fallback, false, false).kind).toBe("events");
  });

  it("rejects non-finite injected clock values", () => {
    expect(() =>
      suggestMove(new MonsGame(true, GameVariant.Classic), "fast", () => NaN),
    ).toThrow("automove clock must return a finite number");
  });
});
