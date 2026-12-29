import { afterEach, describe, expect, it, vi } from "vitest";

import { tryLoadPosition } from "../../src/automove/bridge.js";
import * as evaluation from "../../src/automove/evaluation.js";
import {
  DEFAULT_WEIGHTS,
  NORMAL_WEIGHTS,
  normalizeEvalWeights,
} from "../../src/automove/evaluation-weights.js";
import { FastSearcher } from "../../src/automove/search.js";
import { PACKED_SELECTION_PROFILES } from "../../src/automove/selector.js";
import {
  DEFAULT_TUNING,
  MAX_NONTERMINAL_SCORE,
} from "../../src/automove/search-tuning.js";
import * as transposition from "../../src/automove/transposition.js";
import {
  FLAG_EXACT,
  FLAG_LOWER,
  FLAG_MOVE_ONLY,
  FLAG_UPPER,
  FUTILITY_UPPER_TAG,
  TranspositionTable,
  boundDepth,
  boundFlag,
  boundScore,
  canReuseBound,
  isFutilityBound,
  scalarIndex,
  stateKeyHi,
  stateKeyLo,
  transpositionBound,
} from "../../src/automove/transposition.js";
import { MonsGame } from "../../src/engine/game/mons-game.js";
import { HALF_POINT_SCOUT_FEN, resetFastPosition } from "./test-helper.js";

function bound(...args: Parameters<typeof transpositionBound>): number {
  const result = transpositionBound(...args);
  if (result === undefined) throw new Error("expected a cacheable bound");
  return result;
}

function loadedSearcher(game = new MonsGame()): FastSearcher {
  const searcher = new FastSearcher();
  expect(tryLoadPosition(searcher.root, game, 40)).toBe(true);
  return searcher;
}

afterEach(() => vi.restoreAllMocks());

describe("conditional heuristic futility envelopes", () => {
  it.each([
    { best: 5, envelope: 10, upper: 10 },
    { best: 15, envelope: 10, upper: 15 },
    { best: -15.5, envelope: -10.5, upper: -10.5 },
    { best: -999_999, envelope: 20, upper: 20 },
  ])(
    "stores the larger of $best and $envelope exactly",
    ({ best, envelope, upper }) => {
      const stored = bound(2, best, 20, 30, true, true, envelope);
      expect(boundDepth(stored)).toBe(2);
      expect(boundFlag(stored)).toBe(FLAG_UPPER);
      expect(isFutilityBound(stored)).toBe(true);
      expect(boundScore(stored)).toBe(upper);
      expect(canReuseBound(stored, 2, upper - 0.5, 30, true)).toBe(false);
      expect(canReuseBound(stored, 2, upper, 30, true)).toBe(true);
      expect(canReuseBound(stored, 2, upper + 0.5, 30, true)).toBe(true);
    },
  );

  it("requires the same depth and an enabled heuristic", () => {
    const stored = bound(2, 5, 10, 20, true, true, 10);
    expect(canReuseBound(stored, 1, 10, 20, true)).toBe(false);
    expect(canReuseBound(stored, 3, 10, 20, true)).toBe(false);
    expect(canReuseBound(stored, 2, 10, 20, false)).toBe(false);
  });

  it.each([
    { best: 5, enabled: false, envelope: 10 },
    { best: 5, enabled: true, envelope: undefined },
    { best: 15, enabled: true, envelope: 10 },
  ])(
    "keeps only the move when the estimate cannot bound the result %#",
    ({ best, enabled, envelope }) => {
      const stored = bound(1, best, 10, 20, true, enabled, envelope);
      expect(boundFlag(stored)).toBe(FLAG_MOVE_ONLY);
      expect(isFutilityBound(stored)).toBe(false);
      expect(canReuseBound(stored, 1, 10, 20, true)).toBe(false);
    },
  );

  it("keeps the terminal band out of the table", () => {
    const limit = MAX_NONTERMINAL_SCORE;
    const inside = bound(1, 5, limit, evaluation.WIN_VALUE, true, true, limit);
    expect(isFutilityBound(inside)).toBe(true);
    expect(boundScore(inside)).toBe(limit);
    const outside = bound(1, 5, limit + 1, evaluation.WIN_VALUE, true, true, limit + 1);
    expect(isFutilityBound(outside)).toBe(false);
    expect(boundFlag(outside)).toBe(FLAG_MOVE_ONLY);
    expect(boundScore(outside)).toBe(5);
    for (const score of [limit + 1, -limit - 1]) {
      expect(transpositionBound(1, score, 0, 1, false, true)).toBeUndefined();
    }
  });

  it.each([
    { score: 15, flag: FLAG_EXACT },
    { score: 25, flag: FLAG_LOWER },
    { score: 5, flag: FLAG_UPPER },
  ])("reuses deeper ordinary bounds of type $flag", ({ score, flag }) => {
    const stored = bound(3, score, 10, 20, false, true);
    expect(isFutilityBound(stored)).toBe(false);
    expect(boundFlag(stored)).toBe(flag);
    expect(canReuseBound(stored, 1, 10, 20, false)).toBe(true);
    expect(canReuseBound(stored, 4, 10, 20, true)).toBe(false);
    expect(canReuseBound(stored, 1, 0, 30, true)).toBe(flag === FLAG_EXACT);
    if (flag !== FLAG_UPPER) {
      expect(canReuseBound(stored | FUTILITY_UPPER_TAG, 3, 30, 40, true)).toBe(false);
    }
  });

  it("distinguishes active colors in the transposition key", () => {
    const table = new TranspositionTable();
    table.prepare(() => false);
    const position = loadedSearcher().root;
    for (const active of [0, 1]) {
      resetFastPosition(position, { active });
      const scalar = scalarIndex(position);
      const lo = stateKeyLo(position, scalar);
      const hi = stateKeyHi(position, scalar);
      expect(table.lookup(lo, hi)).toBeUndefined();
      const stored = bound(1, 5, 10, 20, true, true, 10);
      table.store(lo, hi, stored, 1);
      const slot = table.lookup(lo, hi);
      if (slot === undefined) throw new Error("missing active-color entry");
      expect(table.boundAt(slot)).toBe(stored);
    }
  });
});

describe("futility pruning during search", () => {
  it("preserves Black's score sign when Normal reuses a futility bound", () => {
    const game = MonsGame.fromFen(HALF_POINT_SCOUT_FEN);
    if (!game) throw new Error("scout fixture must parse");
    expect(game.activeColor).toBe("black");
    const searcher = loadedSearcher(game);
    const reuse = vi.spyOn(transposition, "canReuseBound");
    const { limits, weights } = PACKED_SELECTION_PROFILES.normal;
    const result = searcher.search(
      { ...limits, maxDepth: 4, maxNodes: 4_096 },
      () => false,
      weights,
    );
    expect(
      reuse.mock.calls.some(
        ([stored], index) =>
          isFutilityBound(stored) &&
          boundScore(stored) !== 0 &&
          reuse.mock.results[index]?.value === true,
      ),
    ).toBe(true);
    expect(result).toMatchObject({ supported: true, depth: 4, score: -23_971 });
  });

  it("returns the searched score when Normal stores a larger futility estimate", () => {
    const searcher = loadedSearcher();
    const { limits, weights } = PACKED_SELECTION_PROFILES.normal;
    const result = searcher.search(
      { ...limits, maxDepth: 6, maxNodes: 18_467 },
      () => false,
      weights,
    );
    expect(result).toMatchObject({ depth: 6, nodes: 18_467, score: 6_507 });
  });

  it.each([false, true])(
    "propagates selectivity only for a tagged cutoff (tagged=%s)",
    (tagged) => {
      const searcher = loadedSearcher();
      const upper = bound(1, 0, 0, 1, tagged, true, tagged ? 0 : undefined);
      vi.spyOn(TranspositionTable.prototype, "lookup").mockReturnValue(0);
      vi.spyOn(TranspositionTable.prototype, "boundAt").mockReturnValue(upper);
      vi.spyOn(TranspositionTable.prototype, "moveAt").mockReturnValue(0);
      vi.spyOn(evaluation, "evaluateWithTables").mockReturnValue(0);
      const store = vi.spyOn(TranspositionTable.prototype, "store");
      const tuning = {
        ...DEFAULT_TUNING,
        cacheFutilityUpper: true,
        moveCountPruning: false,
      };
      const result = searcher.search(
        { maxDepth: 3, maxNodes: 20_000, tuning },
        () => false,
        NORMAL_WEIGHTS,
      );
      expect(result.depth).toBe(3);
      expect(result.score).toBe(0);
      const parentBounds = store.mock.calls
        .map(([, , value]) => value)
        .filter((value) => boundDepth(value) === 2);
      expect(parentBounds.length).toBeGreaterThan(0);
      expect(
        parentBounds.every((value) => (boundFlag(value) === FLAG_MOVE_ONLY) === tagged),
      ).toBe(true);
    },
  );

  it("applies the depth margin only to a quiet tail pruned at this node", () => {
    const searcher = loadedSearcher();
    const store = vi.spyOn(transposition, "transpositionBound");
    vi.spyOn(evaluation, "evaluateWithTables").mockImplementation(
      (position) => position.monsMoves * 30,
    );
    const tuning = {
      ...DEFAULT_TUNING,
      cacheFutilityUpper: true,
      moveCountPruning: false,
      futilityMargin: 10,
    };
    const limits = { maxDepth: 4, maxNodes: 20_000, tuning };
    searcher.search(limits, () => false, NORMAL_WEIGHTS);
    const margins = new Set<number>();
    for (const [depth, , , , selective, , envelope] of store.mock.calls) {
      if (envelope === undefined) continue;
      expect(selective).toBe(true);
      expect(depth).toBeLessThanOrEqual(2);
      expect(envelope % 30).toBe(depth * 10);
      margins.add(depth);
    }
    expect(margins).toEqual(new Set([1, 2]));

    store.mockClear();
    searcher.search(
      {
        ...limits,
        tuning: {
          ...tuning,
          moveCountPruning: true,
          moveCountBase: 1,
          moveCountFactor: 0,
        },
      },
      () => false,
      NORMAL_WEIGHTS,
    );
    expect(store.mock.calls.some((args) => args[4])).toBe(true);
    expect(store.mock.calls.every((args) => args[6] === undefined)).toBe(true);
  });

  it("switches the heuristic on and off when reusing one searcher", () => {
    const searcher = loadedSearcher();
    const store = vi.spyOn(transposition, "transpositionBound");
    const limits = { maxDepth: 4, maxNodes: 4_096 };
    const custom = normalizeEvalWeights({ ...NORMAL_WEIGHTS });
    for (const [weights, enabled] of [
      [NORMAL_WEIGHTS, true],
      [NORMAL_WEIGHTS, false],
      [DEFAULT_WEIGHTS, true],
      [DEFAULT_WEIGHTS, false],
      [custom, true],
      [custom, false],
      [NORMAL_WEIGHTS, true],
    ] as const) {
      store.mockClear();
      searcher.search(
        { ...limits, tuning: { ...DEFAULT_TUNING, cacheFutilityUpper: enabled } },
        () => false,
        weights,
      );
      expect(store).toHaveBeenCalled();
      expect(store.mock.calls.every((args) => args[5] === enabled)).toBe(true);
      expect(
        store.mock.results.some(
          ({ value }) => value !== undefined && isFutilityBound(value),
        ),
      ).toBe(enabled);
    }
  });

  it("does not publish a bound from an interrupted child", () => {
    const searcher = loadedSearcher();
    const store = vi.spyOn(TranspositionTable.prototype, "store");
    const lookup = vi.spyOn(TranspositionTable.prototype, "lookup");
    const tuning = { ...DEFAULT_TUNING, cacheFutilityUpper: true };
    const first = searcher.search(
      { maxDepth: 1, maxNodes: 4096, tuning },
      () => false,
      NORMAL_WEIGHTS,
    );
    const run = (remaining: number) =>
      searcher.search(
        { maxDepth: 2, maxNodes: first.nodes + remaining, tuning },
        () => false,
        NORMAL_WEIGHTS,
      );
    expect(run(0)).toEqual(first);
    expect(lookup).not.toHaveBeenCalled();
    const interrupted = run(3);
    expect(interrupted.depth).toBe(1);
    expect(interrupted.nodes).toBe(first.nodes + 3);
    expect(lookup).toHaveBeenCalledOnce();
    expect(store).not.toHaveBeenCalled();
  });
});
