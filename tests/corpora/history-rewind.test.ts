import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { expect, it } from "vitest";

import { Game, type GameVariant } from "../../src/entrypoints/mons-rules.js";

it("undoes, replays and rewinds recorded games across turn and winner boundaries", () => {
  const source = new URL(
    "../../test-data/complete-games/v1/complete-games.jsonl",
    import.meta.url,
  );
  const records = readFileSync(source, "utf8").trimEnd().split("\n");
  let takebacks = 0;
  let rewinds = 0;
  for (const [index, line] of records.entries()) {
    const { gameVariant, turns } = JSON.parse(line) as {
      gameVariant: GameVariant;
      turns: string[][];
    };
    const game = new Game({ variant: gameVariant });
    const fens = [game.toFen()];
    for (const turn of turns) {
      for (const [step, input] of turn.entries()) {
        const label = `game ${index + 1}, ply ${fens.length}`;
        const result = game.playFen(input);
        assert.equal(result.kind, "complete", label);
        const after = game.toFen();
        const withinTurn = step + 1 < turn.length;
        assert.equal(game.canTakeback(game.activeColor), withinTurn, label);
        if (withinTurn) {
          assert.equal(game.takeback().kind, "complete", label);
          assert.equal(game.toFen(), fens.at(-1), label);
          assert.deepEqual(game.playFen(input), result, label);
          assert.equal(game.toFen(), after, label);
          takebacks++;
        }
        fens.push(after);
      }
    }
    assert.deepEqual(
      game.trackingEntries.map((entry) => entry.fen),
      fens,
    );
    let current = game;
    for (let i = fens.length - 2; i >= 0; i--) {
      const previous = current.previousTurn([]);
      assert(previous);
      assert.equal(previous.toFen(), fens[i]);
      assert(previous.historyVerified);
      current = previous;
      rewinds++;
    }
    assert.equal(current.previousTurn([]), undefined);
    assert.equal(game.toFen(), fens.at(-1));
  }
  expect(rewinds).toBe(169_480);
  expect(takebacks).toBe(169_480 - 25_185);
}, 120_000);
