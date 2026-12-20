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
    | { readonly kind: "retained-fixture"; readonly label: string };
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
  };
  readonly changesFromV20: {
    readonly fastObservations: number;
    readonly normalObservations: number;
    readonly proObservations: number;
  };
  readonly candidate: {
    readonly sourceTreeSha256: string;
    readonly publicBundleSha256: string;
    readonly baselineBundleSha256: string;
    readonly matchRunnerSha256: string;
  };
};

const EXPECTED_CHANGED_IDS = Object.freeze({
  fast: ["retained-release"],
  normal: ["initial-InnerWedgeManaRows", "retained-release"],
  pro: ["initial-OffsetArcManaRows", "initial-AlternatingManaRows"],
} satisfies Readonly<Record<Preference, readonly string[]>>);

function archivedSuggestionKind(suggestion: ReturnType<Game["suggestMove"]>): number {
  return suggestion === undefined ? 0 : 3;
}

function archivedPlayResultKind(result: ReturnType<Game["playFen"]>): number {
  return result.kind === "invalid" ? 0 : 3;
}

const corpusDirectory = fileURLToPath(
  new URL("../../test-data/automove-decisions/v21/", import.meta.url),
);
const previousCorpusDirectory = fileURLToPath(
  new URL("../../test-data/automove-decisions/v20/", import.meta.url),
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

describe("automove decision corpus", () => {
  beforeAll(() => {
    vi.spyOn(globalThis.performance, "now").mockReturnValue(manifest.fixedClockNowMs);
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it.each([
    { gameNumber: 248, plies: 128, white: 4, black: 1, target: 5 },
    { gameNumber: 265, plies: 69, white: 2, black: 2, target: 4 },
    { gameNumber: 560, plies: 83, white: 3, black: 4, target: 5 },
    { gameNumber: 772, plies: 54, white: 3, black: 0, target: 5 },
    { gameNumber: 1238, plies: 138, white: 4, black: 3, target: 5 },
  ])(
    "reaches $target points this turn in game $gameNumber",
    ({ gameNumber, plies, white, black, target }) => {
      const line = recordedGames[gameNumber - 1];
      if (!line) throw new Error(`missing game ${gameNumber}`);
      const { gameVariant, turns } = JSON.parse(line) as {
        gameVariant: GameVariant;
        turns: string[][];
      };
      const game = new Game({ variant: gameVariant });
      for (const input of turns.flat().slice(0, plies)) {
        expect(game.playFen(input).kind).toBe("complete");
      }
      expect(game.scores).toEqual({ white, black });
      expect(game.activeColor).toBe("white");
      for (const mode of PREFERENCES) {
        const replay = Game.fromFen(game.toFen());
        if (!replay) throw new Error("recorded position must parse");
        while (replay.turnNumber === game.turnNumber && !replay.winner) {
          const move = replay.suggestMove(mode);
          expect(replay.playFen(move?.inputFen ?? "").kind, mode).toBe("complete");
        }
        expect(replay.scores.white, mode).toBeGreaterThanOrEqual(target);
        if (target === 5) expect(replay.winner, mode).toBe("white");
      }
    },
    180_000,
  );

  it("validates the v21 manifest and corpus identity", () => {
    const ids = states.map((state) => state.id);
    const initialStates = states.filter(
      (state) => state.source.kind === "initial-variant",
    );
    const retainedStates = states.filter(
      (state) => state.source.kind === "retained-fixture",
    );

    expect(manifest).toMatchObject({
      schemaVersion: 1,
      corpusVersion: "automove-decisions-v21",
      description: expect.any(String),
      fixedClockNowMs: 0,
      corpusFile: "decisions.jsonl",
      preferenceOrder: PREFERENCES,
      variantOrder: Object.values(GameVariant),
      selection: {
        initialVariantStates: 12,
        retainedRegressionStates: 1,
      },
      changesFromV20: {
        fastObservations: 1,
        normalObservations: 2,
        proObservations: 2,
      },
      candidate: {
        sourceTreeSha256:
          "74940e6746437597a051c130cbfd211dfe56bd0cd12bddc96ac846f751c677f2",
        publicBundleSha256:
          "927e4558c9ae34ccd7dfc22d3fc57468ee9bde4c877b2d79d818aa0ebb0da099",
        baselineBundleSha256:
          "8978608b5db7a3893134ffc570be90a96cf7d4940b9775bde13b2a3cf6bf1569",
        matchRunnerSha256:
          "6e848350f94817545483aefa4fa7152cb1345cfe405b910b1904f941245472b0",
      },
    });
    expect(corpusBytes.byteLength).toBe(manifest.corpusBytes);
    expect(sha256(corpusBytes)).toBe(manifest.corpusSha256);
    expect(states).toHaveLength(manifest.stateCount);
    expect(ids).toEqual([
      ...manifest.variantOrder.map((variant) => `initial-${variant}`),
      "retained-release",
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

  it("pins the exact v20-to-v21 observation delta", () => {
    expect(
      states.map(({ id, variant, source, fen }) => ({
        id,
        variant,
        source,
        fen,
      })),
    ).toEqual(
      previousStates.map(({ id, variant, source, fen }) => ({
        id,
        variant,
        source,
        fen,
      })),
    );

    const previousById = new Map(previousStates.map((state) => [state.id, state]));
    const changedIds = Object.fromEntries(
      PREFERENCES.map((preference) => [
        preference,
        states
          .filter((state) => {
            const previous = previousById.get(state.id);
            return (
              previous === undefined ||
              !isDeepStrictEqual(
                state.decisions[preference],
                previous.decisions[preference],
              )
            );
          })
          .map((state) => state.id),
      ]),
    );

    expect(changedIds).toEqual(EXPECTED_CHANGED_IDS);
    expect(Object.values(changedIds).map((ids) => ids.length)).toEqual([
      manifest.changesFromV20.fastObservations,
      manifest.changesFromV20.normalObservations,
      manifest.changesFromV20.proObservations,
    ]);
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

  it("replays all 39 decisions through the public API", () => {
    expect(replayDecisions(PREFERENCES)).toBe(manifest.decisionCount);
  }, 300_000);

  it("replays all 26 Fast and Normal decisions with fresh compact tables", () => {
    vi.stubGlobal("WeakRef", undefined);
    try {
      expect(replayDecisions(["fast", "normal"])).toBe(26);
    } finally {
      vi.unstubAllGlobals();
    }
  }, 120_000);
});
