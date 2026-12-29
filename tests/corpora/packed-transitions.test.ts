import { expect, it } from "vitest";

import { moveToInputs, tryLoadPosition } from "../../src/automove/bridge.js";
import { generateMoves, MAX_MOVES, SCORE_KEY } from "../../src/automove/moves.js";
import {
  FastPosition,
  applyFastMove,
  positionWinner,
} from "../../src/automove/state.js";
import { deterministicLegalFallback } from "../../src/automove/suggestion.js";
import { inputArrayFen, parseInputArrayFen } from "../../src/engine/codec/input.js";
import { MonsGame } from "../../src/engine/game/mons-game.js";
import { fastPositionSnapshot } from "../automove/test-helper.js";
import { recordedGames } from "../helpers/recorded-games.js";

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
  const moves = new Int32Array(MAX_MOVES);
  const keys = new Int32Array(MAX_MOVES);
  const unranked = new Int32Array(MAX_MOVES);
  const forPool = new Int32Array(MAX_MOVES);
  const poolKeys = new Int32Array(MAX_MOVES);
  const root = new FastPosition();
  const actual = new FastPosition();
  const expected = new FastPosition();
  let positions = 0;
  let transitions = 0;
  for (const { number, gameVariant, turns } of recordedGames()) {
    const game = MonsGame.forReplay(gameVariant, true);
    for (const [ply, recorded] of turns.flat().entries()) {
      const label = `game ${number}, ply ${ply + 1}`;
      if (!tryLoadPosition(root, game, 1)) throw new Error(`Unsupported ${label}`);
      const count = generateMoves(root, moves, keys);
      if (
        generateMoves(root, unranked) !== count ||
        generateMoves(root, forPool, poolKeys, "pool") !== count
      )
        throw new Error(`Inconsistent move counts at ${label}`);
      if (count === 0) {
        const fallback = deterministicLegalFallback(game);
        expect(game.fork().processInput(fallback?.inputs ?? []).kind, label).toBe(
          "events",
        );
      }
      for (let i = 0; i < count; i++) {
        const move = moves[i];
        if (move === undefined) throw new Error(`Missing generated move at ${label}`);
        if (unranked[i] !== move || forPool[i] !== move)
          throw new Error(`Inconsistent move order at ${label}, slot ${i}`);
        if ((keys[i] ?? 0) >= SCORE_KEY && keys[i] !== poolKeys[i])
          throw new Error(`Lost scoring priority at ${label}, slot ${i}`);
        const inputs = moveToInputs(move);
        const child = game.fork();
        if (
          child.processInput(inputs).kind !== "events" ||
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
      if (!inputs || game.processInput(inputs).kind !== "events") {
        throw new Error(`Failed to replay ${recorded} at ${label}`);
      }
    }
  }
  expect(positions).toBe(169_480);
  expect(transitions).toBe(5_465_369);
}, 600_000);
