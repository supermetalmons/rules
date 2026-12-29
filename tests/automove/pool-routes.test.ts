import { expect, it } from "vitest";

import { moveToInputs, tryLoadPosition } from "../../src/automove/bridge.js";
import { MAX_MOVES, generateFinishes } from "../../src/automove/moves.js";
import { generatePoolFinishes } from "../../src/automove/pool-finishes.js";
import {
  analyzePoolRoutes,
  selectPoolTargets,
} from "../../src/automove/pool-routes.js";
import { FastPosition } from "../../src/automove/state.js";
import { inputArrayFen, parseInputArrayFen } from "../../src/engine/codec/input.js";
import { MonsGame } from "../../src/engine/game/mons-game.js";
import { recordedGame } from "../helpers/recorded-games.js";

function routesAfter(number: number, plies: number, pool: number) {
  const { gameVariant, turns } = recordedGame(number);
  const game = MonsGame.forReplay(gameVariant);
  for (const fen of turns.flat().slice(0, plies)) {
    const inputs = parseInputArrayFen(fen);
    if (!inputs || game.processInput(inputs).kind !== "events")
      throw new Error(`Invalid recorded move ${fen}`);
  }
  const position = new FastPosition();
  if (!tryLoadPosition(position, game, 40))
    throw new Error("Unsupported recorded position");
  const routes = analyzePoolRoutes(position, pool);
  if (!routes) throw new Error(`Expected a scoring route in game ${number}`);
  return routes;
}

function orderedMoves(position: FastPosition, pool?: number) {
  const moves = new Int32Array(MAX_MOVES);
  const keys = new Int32Array(MAX_MOVES);
  const count =
    pool === undefined
      ? generateFinishes(position, moves, keys)
      : generatePoolFinishes(position, moves, keys, pool);
  return Array.from(moves.subarray(0, count), (move, i) => ({
    input: inputArrayFen(moveToInputs(move)),
    key: keys[i] ?? 0,
  }));
}

it("targets the exchange and preserves ties among the best Spirit steps", () => {
  const routes = routesAfter(6, 39, 110);
  expect(routes).toMatchObject({ need: 5, route: 110, exchange: 79 });
  expect(selectPoolTargets(routes)).toMatchObject({ aim: 79, pushTarget: 79 });
  const moves = orderedMoves(routes.position, routes.pool);
  const best = Math.max(...moves.map((m) => m.key));
  expect(best).toBe(74_872);
  expect(moves.filter((m) => m.key === best).map((m) => m.input)).toEqual([
    "l8,5;l7,4",
    "l8,5;l8,4",
    "l8,5;l9,4",
  ]);
});

it("retains the attack on an occupied pool with a Mystic firing line", () => {
  const routes = routesAfter(37, 111, 110);
  expect(routes).toMatchObject({ route: -1, pushTarget: 100, occupied: true });
  expect(selectPoolTargets(routes)).toMatchObject({
    target: 110,
    clearShot: true,
    needsAttack: true,
  });
  expect(orderedMoves(routes.position, routes.pool)).toContainEqual({
    input: "l10,3;l10,2",
    key: 70_000,
  });
});

it("uses the general finish order when an adjacent mana requires another pool", () => {
  const routes = routesAfter(6, 61, 0);
  expect(selectPoolTargets(routes)).toBe("all-pools");
  const general = orderedMoves(routes.position);
  expect(general.length).toBeGreaterThan(0);
  expect(orderedMoves(routes.position, routes.pool)).toEqual(general);
});
