import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { Game } from "../dist/mons-rules.js";

const { values } = parseArgs({ options: { live: { type: "boolean" } } });
if (!values.live) Object.defineProperty(performance, "now", { value: () => 0 });

const records = readFileSync(
  new URL("../test-data/complete-games/v1/complete-games.jsonl", import.meta.url),
  "utf8",
)
  .trimEnd()
  .split("\n");
const modes = ["fast", "normal", "pro"];
const misses = [];
let positions = 0;

for (const [index, line] of records.entries()) {
  const { gameVariant, turns } = JSON.parse(line);
  const source = new Game({ variant: gameVariant });
  for (const turn of turns.slice(0, -1)) {
    for (const input of turn) assert.equal(source.playFen(input).kind, "complete");
  }
  const player = source.activeColor;
  for (const [ply, input] of turns.at(-1).entries()) {
    const fen = source.toFen();
    positions++;
    for (const mode of modes) {
      const game = Game.fromFen(fen);
      while (!game.winner && game.turnNumber === source.turnNumber) {
        const before = game.toFen();
        const suggestion = game.suggestMove(mode);
        assert.equal(game.toFen(), before);
        assert(suggestion, `Missing ${mode} suggestion for ${before}`);
        const { inputFen, inputs, events } = suggestion;
        const expected = { kind: "complete", inputFen, events };
        assert.deepEqual(game.preview(inputs), expected);
        assert.deepEqual(game.playFen(inputFen), expected);
      }
      if (game.winner !== player || game.turnNumber !== source.turnNumber) {
        misses.push({ game: index + 1, ply, mode });
      }
    }
    assert.equal(source.playFen(input).kind, "complete");
  }
  assert.equal(source.winner, player);
}

console.log({ games: records.length, positions, modes, misses });
if (misses.length) process.exitCode = 1;
