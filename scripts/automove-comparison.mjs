import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const dataUrl = (bytes) => `data:text/javascript;base64,${bytes.toString("base64")}`;

export function timingStats(samples) {
  const sorted = samples.toSorted((a, b) => a - b);
  const n = sorted.length;
  assert(n > 0, "At least one timing sample is required");
  const middle = Math.floor(n / 2);
  return {
    mean: samples.reduce((sum, value) => sum + value, 0) / n,
    median: n % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
    p95: sorted[Math.ceil(n * 0.95) - 1],
    max: sorted[n - 1],
  };
}

export function snapshot(file) {
  let bytes = readFileSync(file);
  const source = bytes.toString("utf8");
  if (/^\s*import\s*\{[^}]*\}\s*from\s*["']\.\/rules-core\.js["']/u.test(source)) {
    const core = readFileSync(join(dirname(file), "rules-core.js"));
    bytes = Buffer.from(source.replace("./rules-core.js", dataUrl(core)));
  }
  return { hash: sha256(bytes), url: dataUrl(bytes) };
}

export function starts(Game) {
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
