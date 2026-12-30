import { expect, it } from "vitest";

import { locationIndex } from "../../src/engine/board/geometry.js";
import { parseInputArrayFen } from "../../src/engine/codec/input.js";
import { MonsGame } from "../../src/engine/game/mons-game.js";
import { MAX_INPUTS_PER_MOVE, type Input } from "../../src/engine/model/domain.js";
import { recordedGames } from "../helpers/recorded-games.js";

function countCompletions(game: MonsGame, prefix: Input[]): number {
  const result = game.processInput(prefix, "inspect");
  if (result.kind === "invalid-input" && prefix.length === 1) return 0;
  if (result.kind === "events" && result.events.length) return 1;
  let count = 0;
  if (result.kind === "next-input-options" && prefix.length < MAX_INPUTS_PER_MOVE) {
    for (const { input } of result.nextInputs)
      count += countCompletions(game, [...prefix, input]);
  }
  if (count === 0)
    throw new Error(`No completion for ${JSON.stringify(prefix)} at ${game.fen()}`);
  return count;
}

it("can complete every advertised input prefix throughout the recorded games", () => {
  let positions = 0;
  let completions = 0;
  let suggested = 0;
  for (const { gameVariant, turns } of recordedGames()) {
    const game = MonsGame.forReplay(gameVariant, true);
    for (const move of turns.flat()) {
      const starts = game.processInput([], "inspect");
      if (starts.kind !== "locations-to-start-from" || !starts.locations.length)
        throw new Error(`Missing starting choices at ${game.fen()}`);
      const offered = new Set(starts.locations.map(locationIndex));
      if (offered.size !== starts.locations.length)
        throw new Error(`Duplicate starting choices at ${game.fen()}`);
      const { board, activeColor } = game;
      for (const location of [
        ...board.allMonsLocations(activeColor),
        ...board.allFreeRegularManaLocations(activeColor),
      ]) {
        const count = countCompletions(game, [{ kind: "location", location }]);
        if (count && offered.delete(locationIndex(location))) suggested += count;
        completions += count;
      }
      if (offered.size) throw new Error(`Unplayable starting choice at ${game.fen()}`);
      const inputs = parseInputArrayFen(move);
      if (!inputs || game.processInput(inputs).kind !== "events")
        throw new Error(`Cannot replay ${move}`);
      positions++;
    }
  }
  expect(positions).toBe(169_480);
  expect(suggested).toBe(5_271_340);
  expect(completions).toBe(9_204_405);
}, 180_000);
