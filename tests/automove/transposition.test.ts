import { describe, expect, it, vi } from "vitest";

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
