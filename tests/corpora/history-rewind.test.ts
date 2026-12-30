import assert from "node:assert/strict";

import { expect, it } from "vitest";

import { Game } from "../../src/entrypoints/mons-rules.js";
import { recordedGames } from "../helpers/recorded-games.js";

it("undoes, replays and rewinds recorded games across turn and winner boundaries", () => {
  let takebacks = 0;
  let rewinds = 0;
  for (const { number, gameVariant, turns } of recordedGames()) {
    const game = new Game({ variant: gameVariant });
    const fens = [game.toFen()];
    const snapshots: (readonly string[])[] = [];
    for (const turn of turns) {
      for (const [step, input] of turn.entries()) {
        const label = `game ${number}, ply ${fens.length}`;
        snapshots.push(game.takebackFens);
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
      const saved = snapshots[i];
      assert(saved);
      const withoutSnapshots = current.previousTurn([]);
      assert.equal(withoutSnapshots?.toFen(), fens[i]);
      assert.deepEqual(withoutSnapshots?.takebackFens, []);
      const previous = current.previousTurn(saved);
      assert(previous);
      assert.equal(previous.toFen(), fens[i]);
      assert.deepEqual(previous.takebackFens, saved);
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
