import { readFileSync } from "node:fs";

import { expect, it } from "vitest";

import { moveToInputs, tryLoadPosition } from "../../src/automove/bridge.js";
import { generateMoves, MAX_MOVES } from "../../src/automove/moves.js";
import {
  FastPosition,
  applyFastMove,
  positionWinner,
} from "../../src/automove/state.js";
import { deterministicLegalFallbackInputs } from "../../src/automove/suggestion.js";
import type { GameVariant } from "../../src/engine/board/config.js";
import { inputArrayFen, parseInputArrayFen } from "../../src/engine/codec/input.js";
import { MonsGame } from "../../src/engine/game/mons-game.js";
import { fastPositionSnapshot } from "../automove/test-helper.js";

function sameValues(left: ArrayLike<number>, right: ArrayLike<number>): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function matches(actual: FastPosition, expected: FastPosition): boolean {
  return (
    actual.whiteScore === expected.whiteScore &&
    actual.blackScore === expected.blackScore &&
    actual.active === expected.active &&
    actual.firstTurn === expected.firstTurn &&
    actual.actionsUsed === expected.actionsUsed &&
    actual.monsMoves === expected.monsMoves &&
    actual.manaMoves === expected.manaMoves &&
    actual.hashLo === expected.hashLo &&
    actual.hashHi === expected.hashHi &&
    actual.manaCount === expected.manaCount &&
    sameValues(actual.cells, expected.cells) &&
    sameValues(actual.squares, expected.squares) &&
    sameValues(actual.potions, expected.potions) &&
    sameValues(actual.monLocations, expected.monLocations) &&
    sameValues(actual.freeMana, expected.freeMana) &&
    sameValues(actual.manaIndices, expected.manaIndices)
  );
}

it("agrees with the rules engine on every generated move at recorded positions", () => {
  const source = new URL(
    "../../test-data/complete-games/v1/complete-games.jsonl",
    import.meta.url,
  );
  const records = readFileSync(source, "utf8").trimEnd().split("\n");
  const moves = new Int32Array(MAX_MOVES);
  const root = new FastPosition();
  const actual = new FastPosition();
  const expected = new FastPosition();
  let positions = 0;
  let transitions = 0;
  for (const [index, line] of records.entries()) {
    const { gameVariant, turns } = JSON.parse(line) as {
      gameVariant: GameVariant;
      turns: string[][];
    };
    const game = MonsGame.forReplay(gameVariant, true);
    for (const [ply, recorded] of turns.flat().entries()) {
      const label = `game ${index + 1}, ply ${ply + 1}`;
      if (!tryLoadPosition(root, game, 1)) throw new Error(`Unsupported ${label}`);
      const count = generateMoves(root, moves);
      if (count === 0) {
        const fallback = deterministicLegalFallbackInputs(game);
        expect(game.fork().processInput(fallback, false, false).kind, label).toBe(
          "events",
        );
      }
      for (let i = 0; i < count; i++) {
        const move = moves[i];
        if (move === undefined) throw new Error(`Missing generated move at ${label}`);
        const inputs = moveToInputs(move);
        const child = game.fork();
        if (
          child.processInput(inputs, false, false).kind !== "events" ||
          !tryLoadPosition(expected, child, 0)
        ) {
          throw new Error(`Rejected ${inputArrayFen(inputs)} at ${label}`);
        }
        actual.copyFrom(root);
        const winner = applyFastMove(actual, move);
        if (winner !== positionWinner(expected) || !matches(actual, expected)) {
          const context = `${label}, ${inputArrayFen(inputs)}`;
          expect(winner, context).toBe(positionWinner(expected));
          expect(fastPositionSnapshot(actual), context).toEqual(
            fastPositionSnapshot(expected),
          );
        }
      }
      positions++;
      transitions += count;
      const inputs = parseInputArrayFen(recorded);
      if (!inputs || game.processInput(inputs, false, false).kind !== "events") {
        throw new Error(`Failed to replay ${recorded} at ${label}`);
      }
    }
  }
  expect(positions).toBe(169_480);
  expect(transitions).toBe(5_465_369);
}, 600_000);
