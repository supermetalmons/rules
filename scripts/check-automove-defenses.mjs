import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { Game } from "../dist/mons-rules.js";

const { values } = parseArgs({
  options: { baseline: { type: "string" }, live: { type: "boolean" } },
});
const baseline = values.baseline
  ? await import(pathToFileURL(resolve(values.baseline)).href)
  : undefined;
const now = performance.now.bind(performance);
let defending = false;
Object.defineProperty(performance, "now", {
  value: () => (defending && values.live ? now() : 0),
});

const records = readFileSync(
  new URL("../test-data/complete-games/v1/complete-games.jsonl", import.meta.url),
  "utf8",
)
  .trimEnd()
  .split("\n");

// Keep the sample fixed so a missed winning reply cannot remove a game from the check.
const games = [
  43, 63, 72, 88, 95, 103, 114, 126, 137, 152, 173, 175, 231, 263, 305, 309, 318, 324,
  343, 367, 374, 403, 433, 436, 466, 484, 496, 534, 557, 566, 596, 605, 613, 637, 665,
  695, 697, 729, 730, 744, 752, 762, 767, 771, 777, 808, 811, 812, 816, 821, 822, 849,
  854, 862, 865, 920, 926, 941, 952, 962, 983, 1004, 1017, 1041, 1057, 1076, 1104, 1115,
  1121, 1173, 1182, 1204, 1211, 1232, 1234, 1273, 1278, 1290, 1306, 1316, 1327, 1334,
  1349, 1357, 1398, 1408, 1475, 1493, 1506, 1517,
];

function winningReply(fen, recorded) {
  const game = Game.fromFen(fen);
  const turn = game.turnNumber;
  const side = game.activeColor;
  let ply = 0;
  while (!game.winner && game.turnNumber === turn) {
    if (recorded) {
      const move = recorded[ply++];
      if (!move || game.playFen(move).kind !== "complete") return false;
    } else {
      const move = game.suggestMove("fast");
      assert.equal(game.playFen(move.inputFen).kind, "complete");
    }
  }
  return game.winner === side && game.turnNumber === turn;
}

const positions = games.map((number) => {
  const { gameVariant, turns } = JSON.parse(records[number - 1]);
  const game = new Game({ variant: gameVariant });
  const moves = turns.slice(0, -1).flat();
  const reply = turns.at(-1);
  const loss = moves.pop();
  for (const input of moves) assert.equal(game.playFen(input).kind, "complete");
  const fen = game.toFen();
  assert.equal(game.playFen(loss).kind, "complete");
  assert(winningReply(game.toFen(), reply));
  return { number, fen, reply };
});

function check(Defender, label) {
  for (const mode of ["fast", "normal", "pro"]) {
    const misses = [];
    for (const { number, fen, reply } of positions) {
      const game = Defender.fromFen(fen);
      const color = game.activeColor;
      defending = true;
      const { inputFen, inputs, events } = game.suggestMove(mode);
      defending = false;
      assert.equal(game.toFen(), fen);
      assert.deepEqual(game.preview(inputs), { kind: "complete", inputFen, events });
      assert.equal(game.playFen(inputFen).kind, "complete");
      assert.notEqual(game.activeColor, color);
      const next = game.toFen();
      if (winningReply(next, reply) || winningReply(next)) misses.push(number);
    }
    console.log(label, mode, {
      avoided: games.length - misses.length,
      total: games.length,
      misses,
    });
    if (Defender === Game && misses.length) process.exitCode = 1;
  }
}

if (baseline) check(baseline.Game, "baseline");
check(Game, "current");
