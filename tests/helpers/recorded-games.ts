import { readFileSync } from "node:fs";

import type { GameVariant } from "../../src/api/types.js";

export type RecordedGame = {
  readonly gameVariant: GameVariant;
  readonly turns: readonly (readonly string[])[];
};

const source = new URL(
  "../../test-data/complete-games/v1/complete-games.jsonl",
  import.meta.url,
);
const records = readFileSync(source, "utf8").trimEnd().split("\n");

export function recordedGame(number: number): RecordedGame {
  const line = records[number - 1];
  if (!line) throw new Error(`Missing recorded game ${number}`);
  return JSON.parse(line) as RecordedGame;
}

export function* recordedGames() {
  for (let number = 1; number <= records.length; number++) {
    yield { number, ...recordedGame(number) };
  }
}
