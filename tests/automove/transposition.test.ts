import { describe, expect, it, vi } from "vitest";

import { FAST_WORKSPACE_ALLOCATION_FAILED } from "../../src/automove/allocation.js";
import { WIN_VALUE } from "../../src/automove/evaluation.js";
import {
  MAX_NONTERMINAL_SCORE,
  MAX_SEARCH_DEPTH,
} from "../../src/automove/search-tuning.js";
import {
  FLAG_EXACT,
  TranspositionTable,
  boundDepth,
  boundFlag,
  boundScore,
  isFutilityBound,
  transpositionBound,
} from "../../src/automove/transposition.js";

const noTimeout = () => false;

describe("packed transposition table", () => {
  it("round-trips signed half-point scores and full depth without clobbering flags", () => {
    const table = new TranspositionTable();
    expect(table.prepare(noTimeout)).toBe(true);
    for (const score of [-MAX_NONTERMINAL_SCORE, -0.5, 0, 0.5, MAX_NONTERMINAL_SCORE]) {
      const bound = transpositionBound(
        MAX_SEARCH_DEPTH,
        score,
        -WIN_VALUE,
        WIN_VALUE,
        false,
        false,
      );
      if (bound === undefined) throw new Error("expected a nonterminal bound");
      table.store(-1, -1, bound, 42);
      const slot = table.lookup(-1, -1);
      if (slot === undefined) throw new Error("missing bound");
      const stored = table.boundAt(slot);
      expect(boundScore(stored)).toBe(score);
      expect(boundDepth(stored)).toBe(MAX_SEARCH_DEPTH);
      expect(boundFlag(stored)).toBe(FLAG_EXACT);
      expect(isFutilityBound(stored)).toBe(false);
      expect(table.moveAt(slot)).toBe(42);
    }
  });

  it("checks the complete key on collisions and discards entries on generation wrap", () => {
    const table = new TranspositionTable();
    table.prepare(noTimeout);
    expect(table.lookup(0, 0)).toBeUndefined();
    table.store(0, 0, 8, 72);
    for (const [lo, hi] of [
      [1 << 20, 0],
      [1 << 31, 0],
      [3, 1],
      [0, 1 << 20],
    ] as const) {
      expect(table.lookup(lo, hi)).toBeUndefined();
    }
    const original = table.lookup(0, 0);
    if (original === undefined) throw new Error("missing original entry");
    expect(table.boundAt(original)).toBe(8);
    expect(table.moveAt(original)).toBe(72);
    table.store(3, 1, 4, 71);
    expect(table.lookup(0, 0)).toBeUndefined();
    const replacement = table.lookup(3, 1);
    if (replacement === undefined) throw new Error("missing replacement entry");
    expect(table.boundAt(replacement)).toBe(4);
    expect(table.moveAt(replacement)).toBe(71);

    table.prepare(noTimeout);
    expect(table.lookup(3, 1)).toBeUndefined();
    for (let i = 2; i < 1 << 20; i += 1) table.prepare(noTimeout);
    expect(table.lookup(3, 1)).toBeUndefined();
  });

  it.each([39_936, 184_000])(
    "rejects stale indices and replaces collisions at a budget of %i",
    (budget) => {
      const table = new TranspositionTable();
      expect(table.prepare(noTimeout, budget)).toBe(true);
      table.store(0, 0, 8, 72);
      table.store(-1, -1, 4, 71);
      expect(table.prepare(noTimeout, budget)).toBe(true);
      table.store(1, 0, 12, 70);
      expect(table.lookup(0, 0)).toBeUndefined();
      expect(table.lookup(-1, -1)).toBeUndefined();
      expect(table.lookup(1, 0)).toBeDefined();
      table.store(0, 0, 8, 72);
      expect(table.lookup(1 << 20, 0)).toBeUndefined();
      expect(table.lookup(3, 1)).toBeUndefined();
      table.store(3, 1, 4, 71);
      expect(table.lookup(0, 0)).toBeUndefined();
      const slot = table.lookup(3, 1);
      if (slot === undefined) throw new Error("missing replacement entry");
      expect(table.boundAt(slot)).toBe(4);
      expect(table.moveAt(slot)).toBe(71);
    },
  );

  it("switches index widths and dense storage without losing the last record", () => {
    const table = new TranspositionTable();
    for (const budget of [65_535, 65_536, 2_000_000]) {
      const checks = vi.fn(noTimeout);
      expect(table.prepare(checks, budget)).toBe(true);
      expect(checks).toHaveBeenCalledTimes(2);
      expect(table.lookup(0, 0)).toBeUndefined();
      const count = Math.min(budget, 65_536);
      for (let i = 0; i < count; i += 1) table.store(i, 0, 8, i + 1);
      const last = table.lookup(count - 1, 0);
      if (last === undefined) throw new Error("missing last record");
      expect(table.moveAt(last)).toBe(count);
      expect(table.lookup(0, 0)).toBeDefined();
    }
  });

  it("reuses larger tables across modes while expiring the previous search", () => {
    const table = new TranspositionTable();
    for (const budget of [184_000, 2_000_000]) {
      expect(table.prepare(noTimeout, budget)).toBe(true);
      table.store(0, 0, 8, 72);
      const checkAllocation = vi.fn(noTimeout);
      for (const next of [39_936, 184_000, 39_936, budget]) {
        expect(table.prepare(checkAllocation, next)).toBe(true);
        expect(table.lookup(0, 0)).toBeUndefined();
        table.store(0, 0, 4, 71);
        expect(table.lookup(0, 0)).toBeDefined();
      }
      expect(checkAllocation).not.toHaveBeenCalled();
    }
  });

  it("keeps the previous buffers paired when allocating a wider index fails", () => {
    const table = new TranspositionTable();
    table.prepare(noTimeout, 39_936);
    table.store(10, 20, 8, 72);
    const failingIndex = new Proxy(Uint32Array, {
      construct() {
        throw new RangeError("synthetic index allocation");
      },
    });
    vi.stubGlobal("Uint32Array", failingIndex);
    try {
      expect(() => table.prepare(noTimeout, 184_000)).toThrow(
        FAST_WORKSPACE_ALLOCATION_FAILED,
      );
    } finally {
      vi.unstubAllGlobals();
    }
    expect(table.lookup(10, 20)).toBeDefined();
    expect(table.prepare(noTimeout, 184_000)).toBe(true);
    expect(table.lookup(10, 20)).toBeUndefined();
    table.store(10, 20, 4, 71);
    expect(table.lookup(10, 20)).toBeDefined();
  });

  it("reads the bound and move with a single key check", () => {
    const table = new TranspositionTable();
    table.prepare(noTimeout);
    table.store(0, 0, 8, 72);
    const lookup = vi.spyOn(table, "lookup");
    const slot = table.lookup(0, 0);
    if (slot === undefined) throw new Error("missing entry at slot zero");
    expect(table.boundAt(slot)).toBe(8);
    expect(table.moveAt(slot)).toBe(72);
    expect(lookup).toHaveBeenCalledOnce();
  });

  it("honors the deadline on either side of cold allocation", () => {
    const table = new TranspositionTable();
    expect(table.prepare(() => true)).toBe(false);
    let checks = 0;
    expect(table.prepare(() => ++checks === 2)).toBe(false);
    expect(checks).toBe(2);
    expect(table.lookup(0, 0)).toBeUndefined();
    expect(table.prepare(noTimeout)).toBe(true);
    expect(table.lookup(0, 0)).toBeUndefined();
  });
});
