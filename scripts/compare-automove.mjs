import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";

const { values } = parseArgs({
  options: {
    baseline: { type: "string" },
    "baseline-mode": { type: "string" },
    candidate: { type: "string", default: "dist/mons-rules.js" },
    mode: { type: "string" },
    offset: { type: "string", default: "0" },
    pairs: { type: "string", default: "12" },
    workers: { type: "string", default: "1" },
    fixed: { type: "boolean", default: false },
    openings: { type: "boolean", default: false },
  },
});
const { baseline, candidate, mode, fixed } = values;
const against = values["baseline-mode"] ?? mode;
const modes = ["fast", "normal", "pro"];
assert(baseline, "Supply --baseline with the reference bundle path");
assert(modes.includes(mode), "Supply --mode fast, normal or pro");
assert(modes.includes(against), "Supply --baseline-mode fast, normal or pro");
const offset = Number(values.offset);
const pairs = Number(values.pairs);
const workers = Number(values.workers);
assert(Number.isSafeInteger(offset) && offset >= 0);
assert(Number.isSafeInteger(pairs) && pairs > 0);
assert(Number.isSafeInteger(workers) && workers > 0 && workers <= pairs);

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const dataUrl = (bytes) => `data:text/javascript;base64,${bytes.toString("base64")}`;

function snapshot(file) {
  let bytes = readFileSync(file);
  const source = bytes.toString("utf8");
  if (/^\s*import\s*\{[^}]*\}\s*from\s*["']\.\/rules-core\.js["']/u.test(source)) {
    const core = readFileSync(join(dirname(file), "rules-core.js"));
    bytes = Buffer.from(source.replace("./rules-core.js", dataUrl(core)));
  }
  return { hash: sha256(bytes), url: dataUrl(bytes) };
}

function starts(Game) {
  const source = new URL(
    "../test-data/complete-games/v1/complete-games.jsonl",
    import.meta.url,
  );
  const positions = new Map();
  for (const line of readFileSync(source, "utf8").trimEnd().split("\n")) {
    const { gameVariant, turns } = JSON.parse(line);
    const last = Math.min(turns.length - 2, 8, Math.ceil(turns.length * 0.52));
    if (last < 2) continue;
    const hash = sha256("december-strength-v1/" + line);
    const count = 2 + (Number.parseInt(hash.slice(-8), 16) % (last - 1));
    const game = new Game({ variant: gameVariant });
    for (const turn of turns.slice(0, count)) {
      for (const input of turn) assert.equal(game.playFen(input).kind, "complete");
    }
    const fen = game.toFen();
    if (!game.winner && !positions.has(fen)) positions.set(fen, hash);
  }
  return [...positions].sort((a, b) => a[1].localeCompare(b[1])).map(([fen]) => fen);
}

function openings({ Game, GameVariant }) {
  const positions = new Set();
  for (const variant of Object.values(GameVariant)) {
    const root = new Game({ variant });
    positions.add(root.toFen());
    const starts = root.preview([]);
    assert.equal(starts.kind, "awaiting-start");
    for (const position of starts.positions) {
      const first = { kind: "position", position };
      const choices = root.preview([first]);
      assert.equal(choices.kind, "awaiting-input");
      for (const { input } of choices.options) {
        const game = new Game({ variant });
        assert.equal(game.play([first, input]).kind, "complete");
        positions.add(game.toFen());
      }
    }
  }
  return [...positions];
}

function play(engines, fen, color, index) {
  const games = engines.map(({ Game }) => Game.fromFen(fen));
  const moves = [];
  const limit = against === mode ? 350 : 1_400;
  while (!games[0].winner) {
    assert(moves.length < limit, `Unfinished game at start ${index} as ${color}`);
    const candidateMoves = games[0].activeColor === color;
    const mover = candidateMoves ? games[1] : games[0];
    const before = mover.toFen();
    const suggestion = mover.suggestMove(candidateMoves ? mode : against);
    assert.equal(mover.toFen(), before);
    assert(suggestion, "Missing suggestion");
    const { inputs, events, inputFen } = suggestion;
    assert.deepEqual(mover.preview(inputs), { kind: "complete", events, inputFen });
    for (const game of games) {
      assert.equal(game.playFen(inputFen).kind, "complete");
    }
    assert.equal(games[0].toFen(), games[1].toFen());
    moves.push(inputFen);
  }
  assert.equal(games[0].winner, games[1].winner);
  return { color, winner: games[0].winner, moves };
}

if (isMainThread) {
  const reference = snapshot(baseline);
  const challenger = snapshot(candidate);
  const rules = await import(reference.url);
  const pool = values.openings ? openings(rules) : starts(rules.Game);
  const positions = pool.slice(offset, offset + pairs);
  assert.equal(positions.length, pairs, "Requested range exceeds available positions");
  const outcomes = [0, 0, 0];
  let plies = 0;
  const jobs = Array.from({ length: workers }, (_, slot) => {
    const batch = positions.flatMap((fen, i) =>
      i % workers === slot ? [{ fen, index: i + offset }] : [],
    );
    const worker = new Worker(new URL(import.meta.url), {
      argv: process.argv.slice(2),
      workerData: { batch, bundles: [reference.url, challenger.url] },
    });
    worker.on("message", ({ index, games }) => {
      outcomes[games.filter((game) => game.color === game.winner).length] += 1;
      for (const game of games) plies += game.moves.length;
      console.log(JSON.stringify({ index, games }));
    });
    return new Promise((done, reject) => {
      worker.once("error", reject);
      worker.once("exit", (code) =>
        code === 0 ? done() : reject(new Error(`Worker exited with ${code}`)),
      );
    });
  });
  await Promise.all(jobs);
  const [lost, split, won] = outcomes;
  assert.equal(lost + split + won, pairs);
  console.log(
    JSON.stringify({
      baseline: reference.hash,
      candidate: challenger.hash,
      mode,
      ...(against !== mode && { against }),
      fixed,
      ...(values.openings && { openings: true }),
      offset,
      pairs,
      workers,
      plies,
      won,
      split,
      lost,
      wins: won * 2 + split,
      losses: lost * 2 + split,
    }),
  );
} else {
  if (fixed) Object.defineProperty(performance, "now", { value: () => 0 });
  const engines = await Promise.all(workerData.bundles.map((url) => import(url)));
  for (const { fen, index } of workerData.batch) {
    const colors = index % 2 === 0 ? ["black", "white"] : ["white", "black"];
    const games = colors.map((color) => play(engines, fen, color, index));
    parentPort.postMessage({ index, games });
  }
}
