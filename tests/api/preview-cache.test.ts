import { afterEach, describe, expect, it, vi } from "vitest";

import { Game, type Input } from "../../src/entrypoints/mons-rules.js";
import { GameHistory } from "../../src/engine/game/history.js";
import * as options from "../../src/engine/game/input-options.js";
import { MonsGame } from "../../src/engine/game/mons-game.js";

const start = { kind: "position", position: { row: 10, column: 3 } } as const;
const move = [
  start,
  { kind: "position", position: { row: 9, column: 2 } },
] as const satisfies readonly Input[];

afterEach(() => vi.restoreAllMocks());

describe("input previews", () => {
  it("shares the start query's options with later previews and play", () => {
    const game = new Game();
    const fork = vi.spyOn(MonsGame.prototype, "fork");
    const generate = vi.spyOn(options, "generateSecondInputOptions");
    const starts = game.preview([]);
    expect(starts.kind).toBe("awaiting-start");
    expect(generate).toHaveBeenCalled();
    generate.mockClear();

    const partial = game.preview([start]);
    expect(partial.kind).toBe("awaiting-input");
    expect(game.preview([])).toEqual(starts);
    expect(game.preview([start])).toEqual(partial);
    expect(game.play(move).kind).toBe("complete");
    expect(generate).not.toHaveBeenCalled();
    expect(fork).not.toHaveBeenCalled();

    expect(game.preview([start]).kind).toBe("invalid");
    expect(game.preview([])).not.toEqual(starts);
    expect(game.takeback().kind).toBe("complete");
    expect(game.preview([])).toEqual(starts);
    expect(game.preview([start])).toEqual(partial);
  });

  it("detaches cached results and simulates complete moves", () => {
    const game = new Game();
    const before = game.toFen();
    const starts = game.preview([]);
    const partial = game.preview([start]);
    if (starts.kind !== "awaiting-start" || partial.kind !== "awaiting-input") {
      throw new Error("initial position must have legal starts and destinations");
    }
    const originalStarts = structuredClone(starts);
    const originalPartial = structuredClone(partial);
    Object.assign(starts.positions[0] ?? {}, { row: -1 });
    Object.assign(partial.options[0]?.input ?? {}, { kind: "takeback" });
    expect(game.preview([])).toEqual(originalStarts);
    expect(game.preview([start])).toEqual(originalPartial);

    const preview = game.preview(move);
    expect(game.toFen()).toBe(before);
    expect(game.trackingEntries).toEqual([]);
    expect(game.play(move)).toEqual(preview);
  });

  it("previews takebacks without copying the game or preparing a history change", () => {
    const game = new Game();
    const copy = vi.spyOn(MonsGame.prototype, "copy");
    const prepare = vi.spyOn(GameHistory.prototype, "prepareTakeback");
    const inputs = [{ kind: "takeback" }] as const;
    const before = game.toFen();
    expect(game.preview(inputs)).toEqual({ kind: "invalid", inputFen: "z" });
    expect(game.play(move).kind).toBe("complete");
    const after = game.toFen();
    const fens = game.takebackFens;
    const entries = game.trackingEntries;
    const takeback = game.preview(inputs);
    expect(takeback).toEqual({ kind: "complete", inputFen: "z", events: inputs });
    expect(copy).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();
    expect(game.toFen()).toBe(after);
    expect(game.takebackFens).toEqual(fens);
    expect(game.trackingEntries).toEqual(entries);
    expect(game.takeback()).toEqual(takeback);
    expect(game.toFen()).toBe(before);
    expect(game.preview(inputs)).toEqual({ kind: "invalid", inputFen: "z" });
  });

  it("keeps play and history identical after a signed-zero preview at counter capacity", () => {
    const fen = `0 0 b 0 0 0 ${Number.MAX_SAFE_INTEGER} 0 2 y0xn10/n11/n11/n11/n11/n11/n11/n11/n11/n11/n11`;
    const warm = Game.fromFen(fen);
    const cold = Game.fromFen(fen);
    if (!warm || !cold) throw new Error("counter-capacity fixture must parse");
    const preview = warm.preview([
      { kind: "position", position: { row: -0, column: -0 } },
    ]);
    expect(preview.kind).toBe("awaiting-input");
    const expected = cold.playFen("l0,0;l1,1");
    expect(expected.kind).toBe("complete");
    expect(warm.playFen("l0,0;l1,1")).toStrictEqual(expected);
    expect(warm.trackingEntries).toStrictEqual(cold.trackingEntries);
  });
});
