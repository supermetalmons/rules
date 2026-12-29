import assert from "node:assert/strict";
import { parseArgs } from "node:util";

import { snapshot, starts } from "./automove-comparison.mjs";

const { values } = parseArgs({
  options: {
    baseline: { type: "string" },
    candidate: { type: "string", default: "dist/mons-rules.js" },
    offset: { type: "string", default: "532" },
    count: { type: "string", default: "96" },
    live: { type: "boolean" },
    exact: { type: "boolean" },
  },
});
assert(!(values.live && values.exact), "Use --exact with the fixed clock only");
assert(values.baseline, "Supply --baseline with the reference bundle path");
const offset = Number(values.offset);
const count = Number(values.count);
assert(Number.isSafeInteger(offset) && offset >= 0);
assert(Number.isSafeInteger(count) && count > 0);

const reference = snapshot(values.baseline);
const challenger = snapshot(values.candidate);
const { Game: Baseline } = await import(reference.url + "#baseline");
const { Game: Candidate } = await import(challenger.url + "#candidate");
const positions = starts(Baseline);
assert(
  offset + count <= positions.length,
  "Requested range exceeds available positions",
);

const now = performance.now.bind(performance);
if (!values.live) Object.defineProperty(performance, "now", { value: () => 0 });

function measure(Game, fen, mode) {
  const game = Game.fromFen(fen);
  const start = now();
  const suggestion = game.suggestMove(mode);
  const elapsed = now() - start;
  assert.equal(game.toFen(), fen);
  assert(suggestion, `Missing ${mode} suggestion for ${fen}`);
  const { inputs, inputFen, events } = suggestion;
  const expected = { kind: "complete", inputFen, events };
  assert.deepEqual(game.preview(inputs), expected);
  assert.deepEqual(game.playFen(inputFen), expected);
  return { elapsed, inputFen, events, after: game.toFen() };
}

function stats(samples) {
  const sorted = samples.toSorted((a, b) => a - b);
  const mean = samples.reduce((sum, x) => sum + x, 0) / samples.length;
  const quantile = (p) => sorted[Math.ceil(sorted.length * p) - 1];
  return { mean, median: quantile(0.5), p95: quantile(0.95), max: sorted.at(-1) };
}

const settings = {
  baselineHash: reference.hash,
  candidateHash: challenger.hash,
  node: process.version,
  live: Boolean(values.live),
  offset,
  count,
};
for (const mode of ["fast", "normal", "pro"]) {
  const before = [];
  const after = [];
  const changed = [];
  for (let i = -12; i < count; i++) {
    const index = (offset + i + positions.length) % positions.length;
    const fen = positions[index];
    const first = i % 2 === 0;
    const a = measure(first ? Baseline : Candidate, fen, mode);
    const b = measure(first ? Candidate : Baseline, fen, mode);
    if (i < 0) continue;
    if (values.exact) {
      const label = `${mode} at recorded start ${index}`;
      assert.equal(a.inputFen, b.inputFen, label);
      assert.deepEqual(a.events, b.events, label);
      assert.equal(a.after, b.after, label);
    }
    before.push(first ? a.elapsed : b.elapsed);
    after.push(first ? b.elapsed : a.elapsed);
    if (a.inputFen !== b.inputFen) changed.push(index);
  }
  const baseline = stats(before);
  const candidate = stats(after);
  const ratio = candidate.mean / baseline.mean;
  console.log(
    JSON.stringify({ ...settings, mode, baseline, candidate, ratio, changed }),
  );
  if (ratio > 1.05) {
    console.error(`${mode} mean latency exceeded 105% of baseline`);
    process.exitCode = 1;
  }
}
