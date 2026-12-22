import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { Game, GameVariant } from "../../src/entrypoints/mons-rules.js";

const PREFERENCES = ["fast", "normal", "pro"] as const;
type Preference = (typeof PREFERENCES)[number];

type DecisionObservation = {
  readonly inputFen: string;
  readonly outputKind: number;
  readonly sourceFenAfterSmartAutomove: string;
  readonly replayOutputKind: number;
  readonly fenAfter: string;
};

type CorpusState = {
  readonly schemaVersion: number;
  readonly id: string;
  readonly variant: string;
  readonly source:
    | { readonly kind: "initial-variant"; readonly variant: string }
    | { readonly kind: "retained-fixture"; readonly label: string }
    | {
        readonly kind: "complete-game";
        readonly gameNumber: number;
        readonly completedTurns: number;
      };
  readonly fen: string;
  readonly decisions: Readonly<Record<Preference, DecisionObservation>>;
};

type CorpusManifest = {
  readonly schemaVersion: number;
  readonly corpusVersion: string;
  readonly description: string;
  readonly fixedClockNowMs: number;
  readonly corpusFile: string;
  readonly corpusSha256: string;
  readonly corpusBytes: number;
  readonly orderedIdsSha256: string;
  readonly stateCount: number;
  readonly decisionCount: number;
  readonly preferenceOrder: readonly string[];
  readonly variantOrder: readonly string[];
  readonly selection: {
    readonly initialVariantStates: number;
    readonly retainedRegressionStates: number;
    readonly completeGameStates: number;
  };
  readonly changesFromV21: {
    readonly fastObservations: number;
    readonly normalObservations: number;
    readonly proObservations: number;
    readonly addedStates: number;
  };
  readonly candidate: {
    readonly sourceTreeSha256: string;
    readonly publicBundleSha256: string;
    readonly baselineBundleSha256: string;
    readonly matchRunnerSha256: string;
  };
};

const EXTRA_STARTS = [
  [450, 3],
  [24, 7],
  [321, 6],
  [1305, 2],
  [293, 8],
] as const;

function archivedSuggestionKind(suggestion: ReturnType<Game["suggestMove"]>): number {
  return suggestion === undefined ? 0 : 3;
}

function archivedPlayResultKind(result: ReturnType<Game["playFen"]>): number {
  return result.kind === "invalid" ? 0 : 3;
}

const corpusDirectory = fileURLToPath(
  new URL("../../test-data/automove-decisions/v22/", import.meta.url),
);
const previousCorpusDirectory = fileURLToPath(
  new URL("../../test-data/automove-decisions/v21/", import.meta.url),
);
const manifest = JSON.parse(
  readFileSync(join(corpusDirectory, "manifest.json"), "utf8"),
) as CorpusManifest;
const recordedGames = readFileSync(
  new URL("../../test-data/complete-games/v1/complete-games.jsonl", import.meta.url),
  "utf8",
).split("\n");
const corpusBytes = readFileSync(join(corpusDirectory, manifest.corpusFile));
const states = corpusBytes
  .toString("utf8")
  .trimEnd()
  .split("\n")
  .map((line) => JSON.parse(line) as CorpusState);
const previousStates = readFileSync(
  join(previousCorpusDirectory, "decisions.jsonl"),
  "utf8",
)
  .trimEnd()
  .split("\n")
  .map((line) => JSON.parse(line) as CorpusState);

function sha256(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

function recordedGame(gameNumber: number) {
  const line = recordedGames[gameNumber - 1];
  if (!line) throw new Error(`missing game ${gameNumber}`);
  return JSON.parse(line) as {
    gameVariant: GameVariant;
    turns: string[][];
  };
}

function recordedPosition(
  gameNumber: number,
  plies: number,
  ...variation: string[]
): Game {
  const { gameVariant, turns } = recordedGame(gameNumber);
  const game = new Game({ variant: gameVariant });
  for (const input of [...turns.flat().slice(0, plies), ...variation]) {
    expect(game.playFen(input).kind).toBe("complete");
  }
  return game;
}

function suggestedTurn(game: Game, mode: Preference): Game {
  const replay = Game.fromFen(game.toFen());
  if (!replay) throw new Error("recorded position must parse");
  while (replay.turnNumber === game.turnNumber && !replay.winner) {
    const move = replay.suggestMove(mode);
    expect(replay.playFen(move?.inputFen ?? "").kind, mode).toBe("complete");
  }
  return replay;
}

function expectScoresThisTurn(game: Game, target = 5) {
  for (const mode of PREFERENCES) {
    const replay = suggestedTurn(game, mode);
    expect(replay.scores[game.activeColor], mode).toBeGreaterThanOrEqual(target);
    if (target === 5) expect(replay.winner, mode).toBe(game.activeColor);
  }
}

describe("automove decision corpus", () => {
  beforeAll(() => {
    vi.spyOn(globalThis.performance, "now").mockReturnValue(manifest.fixedClockNowMs);
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it.each([
    [462, 102, "l4,4;l3,4", "l6,7;l7,6"],
    [674, 117, "l9,6;l8,8;l7,7", "l9,2;l8,1"],
    [754, 100, "l10,1;l9,0", "l8,7;l7,7"],
    [980, 100, "l9,2;l8,1", "l9,7;l10,8"],
    [980, 100, "l9,2;l8,2", "l9,7;l10,8"],
    [1504, 70, "l8,8;l9,9", "l8,9;l7,8"],
    [1504, 70, "l8,8;l9,9", "l8,9;l7,9"],
    [1504, 70, "l8,8;l9,9", "l8,9;l8,8"],
  ] as const)(
    "finishes game %i after %i plies followed by %s and %s",
    (gameNumber, plies, first, last) => {
      expectScoresThisTurn(recordedPosition(gameNumber, plies, first, last));
    },
    60_000,
  );

  it.each([
    [662, 88, "l8,3;l8,2"],
    [662, 88, "l8,3;l9,2"],
    [1244, 68, "l2,1;l1,0"],
    [1244, 68, "l2,1;l1,1"],
  ] as const)(
    "saves both Spirit pushes in game %i after %i plies and %s",
    (gameNumber, plies, move) => {
      expectScoresThisTurn(recordedPosition(gameNumber, plies, move));
    },
    60_000,
  );

  it("leaves a step for the Spirit before the Drainer delivery in game 541", () => {
    expectScoresThisTurn(recordedPosition(541, 97, "l10,10;l9,10"));
  }, 60_000);

  it("boosts the Drainer after an early approach in game 744", () => {
    expectScoresThisTurn(recordedPosition(744, 89, "l3,2;l4,2"));
  }, 60_000);

  it("defends against a steal and a regular mana step in game 744", () => {
    const game = recordedPosition(744, 88);
    for (const mode of PREFERENCES) {
      expect(game.suggestMove(mode)?.inputFen, mode).toBe("l5,2;l6,3");
    }
    expect(game.playFen("l6,7;l7,8").kind).toBe("complete");
    expectScoresThisTurn(game);
  }, 60_000);

  it("looks past the first 20 refuted mana moves in game 941", () => {
    const game = recordedPosition(941, 71);
    const before = game.toFen();
    expect(game.activeColor).toBe("white");
    for (const mode of PREFERENCES) {
      expect(game.suggestMove(mode)?.inputFen, mode).toBe("l8,3;l7,4");
      expect(game.toFen()).toBe(before);
    }
    for (const move of [
      "l6,7;l7,8",
      "l7,0;l6,1",
      "l6,1;l8,3;l8,2",
      "l6,1;l8,2;l9,1",
      "l6,1;l7,0",
      "l7,0;l9,1;l10,0",
      "l0,1;l0,0",
    ]) {
      expect(game.playFen(move).kind).toBe("complete");
    }
    expect(game.winner).toBe("black");
  }, 60_000);

  it.each([
    [138, 81, 18],
    [636, 74, 26],
    [1138, 95, 14],
  ] as const)(
    "finds a winning reply to every handoff in game %i after %i plies",
    (gameNumber, plies, count) => {
      const game = recordedPosition(gameNumber, plies);
      const starts = game.preview([]);
      if (starts.kind !== "awaiting-start") throw new Error("expected mana starts");
      let checked = 0;
      for (const position of starts.positions) {
        const start = { kind: "position", position } as const;
        const next = game.preview([start]);
        if (next.kind !== "awaiting-input") throw new Error("expected destinations");
        for (const { action, input } of next.options) {
          expect(action).toBe("mana-move");
          const handoff = Game.fromFen(game.toFen());
          if (!handoff) throw new Error("handoff position must parse");
          expect(handoff.play([start, input]).kind).toBe("complete");
          expect(handoff.activeColor).not.toBe(game.activeColor);
          expectScoresThisTurn(handoff);
          checked++;
        }
      }
      expect(checked).toBe(count);
    },
    60_000,
  );

  it.each([
    [1290, 108, [], "l3,8;l2,8"],
    [1398, 76, ["l0,0;l1,0"], "l3,4;l2,3"],
  ] as const)(
    "defends against the alternative winning reply in game %i",
    (gameNumber, plies, variation, loss) => {
      expectScoresThisTurn(recordedPosition(gameNumber, plies, ...variation, loss));
      for (const mode of PREFERENCES) {
        const game = recordedPosition(gameNumber, plies, ...variation);
        const defender = game.activeColor;
        const move = game.suggestMove(mode);
        expect(move?.inputFen, mode).not.toBe(loss);
        expect(game.playFen(move?.inputFen ?? "").kind).toBe("complete");
        expect(game.activeColor).not.toBe(defender);
        expect(suggestedTurn(game, "fast").winner, mode).toBeUndefined();
      }
    },
    60_000,
  );

  it.each([309, 1334, 1357, 1398])(
    "disrupts the recorded winning reply and a new Fast reply in game %i",
    (gameNumber) => {
      const { turns } = recordedGame(gameNumber);
      const reply = turns.at(-1);
      if (!reply) throw new Error("missing winning turn");
      const plies = turns.slice(0, -1).flat().length - 1;
      for (const mode of PREFERENCES) {
        const game = recordedPosition(gameNumber, plies);
        const defender = game.activeColor;
        const move = game.suggestMove(mode);
        expect(game.playFen(move?.inputFen ?? "").kind, mode).toBe("complete");
        expect(game.activeColor).not.toBe(defender);
        expect(suggestedTurn(game, "fast").winner, mode).toBeUndefined();
        for (const input of reply) {
          if (game.playFen(input).kind !== "complete") break;
        }
        expect(game.winner, mode).toBeUndefined();
      }
    },
    60_000,
  );

  it.each([
    { gameNumber: 94, plies: 180, white: 1, black: 3, target: 5 },
    { gameNumber: 114, plies: 132, white: 4, black: 2, target: 5, mover: "black" },
    { gameNumber: 228, plies: 67, white: 1, black: 0, target: 5 },
    { gameNumber: 248, plies: 128, white: 4, black: 1, target: 5 },
    { gameNumber: 254, plies: 182, white: 3, black: 2, target: 5 },
    { gameNumber: 265, plies: 69, white: 2, black: 2, target: 4 },
    { gameNumber: 282, plies: 83, white: 3, black: 2, target: 5 },
    { gameNumber: 311, plies: 160, white: 2, black: 3, target: 5, mover: "black" },
    { gameNumber: 322, plies: 125, white: 4, black: 3, target: 5 },
    { gameNumber: 439, plies: 138, white: 3, black: 1, target: 5 },
    { gameNumber: 486, plies: 133, white: 3, black: 3, target: 5, mover: "black" },
    { gameNumber: 508, plies: 154, white: 3, black: 3, target: 5 },
    { gameNumber: 539, plies: 115, white: 4, black: 3, target: 5, mover: "black" },
    { gameNumber: 560, plies: 83, white: 3, black: 4, target: 5 },
    { gameNumber: 593, plies: 119, white: 1, black: 4, target: 5, mover: "black" },
    { gameNumber: 675, plies: 98, white: 3, black: 2, target: 5 },
    { gameNumber: 749, plies: 124, white: 3, black: 4, target: 5 },
    { gameNumber: 772, plies: 54, white: 3, black: 0, target: 5 },
    { gameNumber: 945, plies: 83, white: 3, black: 3, target: 5 },
    { gameNumber: 1014, plies: 68, white: 1, black: 1, target: 5 },
    { gameNumber: 1214, plies: 189, white: 2, black: 3, target: 5, mover: "black" },
    { gameNumber: 1228, plies: 153, white: 4, black: 3, target: 5 },
    { gameNumber: 1238, plies: 138, white: 4, black: 3, target: 5 },
    { gameNumber: 1327, plies: 69, white: 2, black: 0, target: 5 },
    { gameNumber: 1356, plies: 91, white: 3, black: 4, target: 5, mover: "black" },
    { gameNumber: 1361, plies: 69, white: 3, black: 1, target: 5 },
  ])(
    "reaches $target points this turn in game $gameNumber",
    ({ gameNumber, plies, white, black, target, mover = "white" }) => {
      const game = recordedPosition(gameNumber, plies);
      expect(game.scores).toEqual({ white, black });
      expect(game.activeColor).toBe(mover);
      expectScoresThisTurn(game, target);
    },
    180_000,
  );

  it("validates the v22 manifest and corpus identity", () => {
    const ids = states.map((state) => state.id);
    const initialStates = states.filter(
      (state) => state.source.kind === "initial-variant",
    );
    const retainedStates = states.filter(
      (state) => state.source.kind === "retained-fixture",
    );

    expect(manifest).toMatchObject({
      schemaVersion: 1,
      corpusVersion: "automove-decisions-v22",
      description: expect.any(String),
      fixedClockNowMs: 0,
      corpusFile: "decisions.jsonl",
      preferenceOrder: PREFERENCES,
      variantOrder: Object.values(GameVariant),
      selection: {
        initialVariantStates: 12,
        retainedRegressionStates: 1,
        completeGameStates: 5,
      },
      changesFromV21: {
        fastObservations: 13,
        normalObservations: 13,
        proObservations: 13,
        addedStates: 5,
      },
      candidate: {
        sourceTreeSha256:
          "00c54aa4d4f6f1174cd2f07c613e8d243cad51e04f4e58b782e3f39d2d5c6b4b",
        publicBundleSha256:
          "2530c6c5b2b80fc2d6bbaf0346ad24835d74fbf7618e60b733ea03c04c343e67",
        baselineBundleSha256:
          "a986e775210494d2ee054e34baf9d17f1067c0d6ca9cddccc0118b9f765abf78",
        matchRunnerSha256:
          "693fd3d8a91f140993e0bf94c01b284f7ec4204b6de3e95944c7b7882e6c040f",
      },
    });
    expect(corpusBytes.byteLength).toBe(manifest.corpusBytes);
    expect(sha256(corpusBytes)).toBe(manifest.corpusSha256);
    expect(states).toHaveLength(manifest.stateCount);
    expect(ids).toEqual([
      ...manifest.variantOrder.map((variant) => `initial-${variant}`),
      "retained-release",
      ...EXTRA_STARTS.map(([game, turns]) => `game-${game}-after-${turns}`),
    ]);
    expect(new Set(ids).size).toBe(states.length);
    expect(sha256(`${ids.join("\n")}\n`)).toBe(manifest.orderedIdsSha256);
    expect(initialStates).toHaveLength(manifest.selection.initialVariantStates);
    expect(initialStates.map((state) => state.variant)).toEqual(manifest.variantOrder);
    expect(retainedStates).toHaveLength(manifest.selection.retainedRegressionStates);
    expect(
      states.reduce((count, state) => count + Object.keys(state.decisions).length, 0),
    ).toBe(manifest.decisionCount);
    expect(
      states.every(
        (state) =>
          state.schemaVersion === manifest.schemaVersion &&
          isDeepStrictEqual(Object.keys(state.decisions), PREFERENCES),
      ),
    ).toBe(true);
  });

  it("preserves the v21 inputs and changes all 39 previous decisions", () => {
    const original = states.slice(0, previousStates.length);
    const input = ({ id, variant, source, fen }: CorpusState) => ({
      id,
      variant,
      source,
      fen,
    });
    expect(original.map(input)).toEqual(previousStates.map(input));
    for (const preference of PREFERENCES) {
      const changed = original.filter(
        (state, i) =>
          !isDeepStrictEqual(
            state.decisions[preference],
            previousStates[i]?.decisions[preference],
          ),
      );
      expect(changed).toHaveLength(
        manifest.changesFromV21[`${preference}Observations`],
      );
      expect(changed).toHaveLength(previousStates.length);
    }
  });

  it("reconstructs each added decision from its recorded turns", () => {
    const added = states.slice(previousStates.length);
    expect(added).toHaveLength(manifest.changesFromV21.addedStates);
    expect(added).toHaveLength(manifest.selection.completeGameStates);
    for (const [index, [gameNumber, completedTurns]] of EXTRA_STARTS.entries()) {
      const { gameVariant, turns } = recordedGame(gameNumber);
      const game = new Game({ variant: gameVariant });
      for (const input of turns.slice(0, completedTurns).flat()) {
        expect(game.playFen(input).kind).toBe("complete");
      }
      expect(added[index]).toMatchObject({
        variant: gameVariant,
        source: { kind: "complete-game", gameNumber, completedTurns },
        fen: game.toFen(),
      });
    }
  });

  function replayDecisions(preferences: readonly Preference[]): number {
    let decisionCount = 0;
    for (const state of states) {
      for (const preference of preferences) {
        decisionCount += 1;
        const expected = state.decisions[preference];
        const game = Game.fromFen(state.fen);
        expect(game, `${state.id} ${preference}: source FEN`).toBeDefined();
        if (game === undefined) continue;

        const before = game.toFen();
        const suggestion = game.suggestMove(preference);
        expect(
          archivedSuggestionKind(suggestion),
          `${state.id} ${preference}: output kind`,
        ).toBe(expected.outputKind);
        expect(suggestion?.inputFen, `${state.id} ${preference}: input`).toBe(
          expected.inputFen,
        );
        if (suggestion !== undefined) {
          expect(
            game.preview(suggestion.inputs),
            `${state.id} ${preference}: suggestion preview`,
          ).toEqual({
            kind: "complete",
            inputFen: suggestion.inputFen,
            events: suggestion.events,
          });
        }
        expect(game.toFen(), `${state.id} ${preference}: source mutation`).toBe(before);
        expect(game.toFen(), `${state.id} ${preference}: source state`).toBe(
          expected.sourceFenAfterSmartAutomove,
        );

        const replay = Game.fromFen(state.fen);
        expect(replay, `${state.id} ${preference}: replay FEN`).toBeDefined();
        if (replay === undefined) continue;
        const replayOutput = replay.playFen(expected.inputFen);
        expect(
          archivedPlayResultKind(replayOutput),
          `${state.id} ${preference}: replay output kind`,
        ).toBe(expected.replayOutputKind);
        expect(replay.toFen(), `${state.id} ${preference}: replay state`).toBe(
          expected.fenAfter,
        );
      }
    }
    return decisionCount;
  }

  it("replays all 54 decisions through the public API", () => {
    expect(replayDecisions(PREFERENCES)).toBe(manifest.decisionCount);
  }, 300_000);

  it("replays all 36 Fast and Normal decisions with fresh compact tables", () => {
    vi.stubGlobal("WeakRef", undefined);
    try {
      expect(replayDecisions(["fast", "normal"])).toBe(36);
    } finally {
      vi.unstubAllGlobals();
    }
  }, 120_000);
});
