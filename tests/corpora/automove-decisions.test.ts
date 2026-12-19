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
  readonly changesFromV19: {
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
  fast: [],
  normal: ["initial-BentCenterManaRows"],
  pro: ["retained-release"],
} satisfies Readonly<Record<Preference, readonly string[]>>);

function archivedSuggestionKind(suggestion: ReturnType<Game["suggestMove"]>): number {
  return suggestion === undefined ? 0 : 3;
}

function archivedPlayResultKind(result: ReturnType<Game["playFen"]>): number {
  return result.kind === "invalid" ? 0 : 3;
}

const corpusDirectory = fileURLToPath(
  new URL("../../test-data/automove-decisions/v20/", import.meta.url),
);
const previousCorpusDirectory = fileURLToPath(
  new URL("../../test-data/automove-decisions/v19/", import.meta.url),
);
const manifest = JSON.parse(
  readFileSync(join(corpusDirectory, "manifest.json"), "utf8"),
) as CorpusManifest;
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
  ])(
    "Fast reaches $target points this turn in game $gameNumber",
    ({ gameNumber, plies, white, black, target }) => {
      const games = new URL(
        "../../test-data/complete-games/v1/complete-games.jsonl",
        import.meta.url,
      );
      const line = readFileSync(games, "utf8").split("\n")[gameNumber - 1];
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
      const turn = game.turnNumber;
      while (game.turnNumber === turn && !game.winner) {
        expect(game.playFen(game.suggestMove("fast")?.inputFen ?? "").kind).toBe(
          "complete",
        );
      }
      expect(game.scores.white).toBeGreaterThanOrEqual(target);
      if (target === 5) expect(game.winner).toBe("white");
    },
  );

  it("validates the v20 manifest and corpus identity", () => {
    const ids = states.map((state) => state.id);
    const initialStates = states.filter(
      (state) => state.source.kind === "initial-variant",
    );
    const retainedStates = states.filter(
      (state) => state.source.kind === "retained-fixture",
    );

    expect(manifest).toMatchObject({
      schemaVersion: 1,
      corpusVersion: "automove-decisions-v20",
      description: expect.any(String),
      fixedClockNowMs: 0,
      corpusFile: "decisions.jsonl",
      preferenceOrder: PREFERENCES,
      variantOrder: Object.values(GameVariant),
      selection: {
        initialVariantStates: 12,
        retainedRegressionStates: 1,
      },
      changesFromV19: {
        fastObservations: 0,
        normalObservations: 1,
        proObservations: 1,
      },
      candidate: {
        sourceTreeSha256:
          "86022b62fd9a08ae53ddc5989129a6e7059211dc1825893827681040a5f2f492",
        publicBundleSha256:
          "1707013ded1ad96e01bef2b1c35d64f8ae1cef071645170de6fe96e3db76d92f",
        baselineBundleSha256:
          "f843083814ca850e282325c68eed9a87d0082d6ce9e9a7882cba9769cc42fa36",
        matchRunnerSha256:
          "4bceb5ee531e1896ddcef7d9bfd31cbaf9fe568959ade13966a8625584cf5727",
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

  it("pins the exact v19-to-v20 observation delta", () => {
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
      manifest.changesFromV19.fastObservations,
      manifest.changesFromV19.normalObservations,
      manifest.changesFromV19.proObservations,
    ]);
  });

  it("replays all 39 decisions through the public API", () => {
    let decisionCount = 0;
    for (const state of states) {
      for (const preference of PREFERENCES) {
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
    expect(decisionCount).toBe(manifest.decisionCount);
  }, 300_000);
});
