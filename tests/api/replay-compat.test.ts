import { describe, expect, expectTypeOf, it, vi } from "vitest";

import { replayInterleavedMoves } from "../../src/api/replay.js";
import type { InputAction } from "../../src/api/types.js";
import {
  GameVariant as EngineGameVariant,
  type GameVariant as EngineGameVariantValue,
} from "../../src/engine/board/config.js";
import {
  Color as EngineColor,
  Consumable as EngineConsumable,
  Modifier as EngineModifier,
  MonKind as EngineMonKind,
  type Color as EngineColorValue,
  type Consumable as EngineConsumableValue,
  type Mana as EngineMana,
  type Modifier as EngineModifierValue,
  type Mon as EngineMon,
  type MonKind as EngineMonKindValue,
  type NextInputKind,
  type Square as EngineSquare,
} from "../../src/engine/model/domain.js";
import { GameHistory } from "../../src/engine/game/history.js";
import { MonsGame } from "../../src/engine/game/mons-game.js";
import {
  Color,
  Consumable,
  Game,
  GameVariant,
  Modifier,
  MonKind,
  resolveMatch,
  type Color as ColorValue,
  type Consumable as ConsumableValue,
  type GameVariant as GameVariantValue,
  type Mana,
  type Modifier as ModifierValue,
  type Mon,
  type MonKind as MonKindValue,
  type Square,
} from "../../src/entrypoints/mons-rules.js";
import { recordedGame, type RecordedGame } from "../helpers/recorded-games.js";

const WHITE_TURN = [
  "l10,5;l9,5",
  "l9,5;l8,5",
  "l8,5;l7,5",
  "l10,6;l9,6",
  "l9,6;l8,7",
] as const;

const BLACK_TURN = [
  "l0,5;l1,5",
  "l1,5;l2,5",
  "l2,5;l3,5",
  "l3,5;l4,5",
  "l4,5;l5,5",
  "l4,3;l3,2",
] as const;

function appendUnreadableMove(moves: string[]): void {
  Object.defineProperty(moves, moves.length, {
    get() {
      throw new Error("read beyond the end of replay");
    },
  });
}

function allowOneReadPerMove(moves: string[]): void {
  for (const [index, move] of moves.entries()) {
    let read = false;
    Object.defineProperty(moves, index, {
      get() {
        if (read) throw new Error(`read move ${index} twice`);
        read = true;
        return move;
      },
    });
  }
}

function replayCompleteGame(completeGame: RecordedGame): {
  readonly game: Game;
  readonly moves: Record<ColorValue, string[]>;
} {
  const game = new Game({ variant: completeGame.gameVariant });
  const moves: Record<ColorValue, string[]> = {
    [Color.White]: [],
    [Color.Black]: [],
  };
  for (const turn of completeGame.turns) {
    for (const move of turn) {
      moves[game.activeColor].push(move);
      expect(game.playFen(move).kind, move).toBe("complete");
    }
  }
  return { game, moves };
}

describe("interleaved move replay", () => {
  it("shares canonical public contracts with the engine", () => {
    expect(EngineColor).toBe(Color);
    expect(EngineConsumable).toBe(Consumable);
    expect(EngineModifier).toBe(Modifier);
    expect(EngineMonKind).toBe(MonKind);
    expect(EngineGameVariant).toBe(GameVariant);

    expectTypeOf<EngineColorValue>().toEqualTypeOf<ColorValue>();
    expectTypeOf<EngineConsumableValue>().toEqualTypeOf<ConsumableValue>();
    expectTypeOf<EngineModifierValue>().toEqualTypeOf<ModifierValue>();
    expectTypeOf<EngineMonKindValue>().toEqualTypeOf<MonKindValue>();
    expectTypeOf<EngineGameVariantValue>().toEqualTypeOf<GameVariantValue>();
    expectTypeOf<EngineMon>().toEqualTypeOf<Mon>();
    expectTypeOf<EngineMana>().toEqualTypeOf<Mana>();
    expectTypeOf<EngineSquare>().toEqualTypeOf<Square>();
    expectTypeOf<NextInputKind>().toEqualTypeOf<InputAction>();
  });

  it("consumes each color history in active-player order", () => {
    const game = new MonsGame(false, EngineGameVariant.Classic);
    const observedProgress: string[] = [];
    const result = replayInterleavedMoves(
      game,
      WHITE_TURN,
      BLACK_TURN,
      (_replayedGame, progress) => {
        observedProgress.push(
          `${progress.whiteMovesProcessed}:${progress.blackMovesProcessed}`,
        );
        return true;
      },
    );

    expect(result).toEqual({
      status: "complete",
      whiteMovesProcessed: WHITE_TURN.length,
      blackMovesProcessed: BLACK_TURN.length,
    });
    expect(observedProgress[observedProgress.length - 1]).toBe(
      `${WHITE_TURN.length}:${BLACK_TURN.length}`,
    );
    expect(game.activeColor).toBe(EngineColor.White);
  });

  it("reports strict replay failures without applying the invalid move", () => {
    for (const move of [
      "",
      "garbage",
      "l10,5",
      "l10,5;l0,0",
      "garbage;l10,5;l9,5",
      "zjunk",
      "l010,5;l9,5",
      `${WHITE_TURN[0]};l0,0;l0,1;l0,2`,
    ]) {
      const game = new MonsGame(false, EngineGameVariant.Classic);
      const initialFen = game.fen();
      let callbackCount = 0;
      const result = replayInterleavedMoves(game, [move], [], () => {
        callbackCount += 1;
        return true;
      });

      expect(result, move).toEqual({
        status: "invalid-move",
        whiteMovesProcessed: 0,
        blackMovesProcessed: 0,
      });
      expect(callbackCount, move).toBe(0);
      expect(game.fen(), move).toBe(initialFen);
    }
  });

  it("reports the consumed side when its history is exhausted", () => {
    const game = new MonsGame(false, EngineGameVariant.Classic);
    expect(replayInterleavedMoves(game, [WHITE_TURN[0]], [BLACK_TURN[0]])).toEqual({
      status: "missing-move",
      whiteMovesProcessed: 1,
      blackMovesProcessed: 0,
    });
  });
});

describe("Game history", () => {
  it("verifies typed histories and preserves metadata after failure", () => {
    const game = new Game();
    for (const move of WHITE_TURN) {
      expect(game.playFen(move).kind).toBe("complete");
    }
    for (const move of BLACK_TURN) {
      expect(game.playFen(move).kind).toBe("complete");
    }

    const beforeFen = game.toFen();
    expect(
      game.verifyHistory({
        white: WHITE_TURN,
        black: BLACK_TURN,
      }),
    ).toBe(true);
    const takebackBefore = game.takebackFens;
    const trackingBefore = game.trackingEntries;
    expect(takebackBefore.length).toBeGreaterThan(0);
    expect(trackingBefore.length).toBeGreaterThan(0);
    expect(
      trackingBefore.some(({ eventsFen, fen }) => eventsFen !== "" && fen !== ""),
    ).toBe(true);

    expect(
      game.verifyHistory({
        white: ["l10,4;l9,3"],
        black: BLACK_TURN,
      }),
    ).toBe(false);
    expect(game.toFen()).toBe(beforeFen);
    expect(game.historyVerified).toBe(true);
    expect(game.takebackFens).toEqual(takebackBefore);
    expect(game.trackingEntries).toEqual(trackingBefore);
  });

  it("supports empty history and derives a detached previous turn", () => {
    expect(
      new Game().verifyHistory({
        white: [],
        black: [],
      }),
    ).toBe(true);

    const game = new Game();
    expect(game.playFen("l10,3;l9,2").kind).toBe("complete");
    const firstFen = game.toFen();
    expect(game.playFen("l10,4;l9,3").kind).toBe("complete");
    const previous = game.previousTurn(game.takebackFens);
    expect(previous?.toFen()).toBe(firstFen);
    expect(previous?.canTakeback(previous.activeColor)).toBe(true);
    expect(previous?.takeback().kind).toBe("complete");
    expect(previous?.toFen()).not.toBe(firstFen);
    expect(game.trackingEntries.length).toBeGreaterThan(0);

    expect(game.previousTurn(["not-a-fen", game.toFen()])).toBeUndefined();
  });

  it("validates supplied takebacks and lets previous games branch without exporting the tracking log", () => {
    const game = new Game();
    const initial = game.toFen();
    const other = new Game({ variant: GameVariant.OuterEdgeManaRows }).toFen();
    expect(game.playFen("l10,3;l9,2").kind).toBe("complete");
    const first = game.toFen();
    expect(game.playFen("l10,4;l9,3").kind).toBe("complete");
    const original = game.toFen();
    const history = game.trackingEntries;
    const getEntries = vi.spyOn(GameHistory.prototype, "trackingEntries", "get");
    try {
      expect(game.previousTurn(["bad", first])).toBeUndefined();
      expect(game.previousTurn([other, first])).toBeUndefined();
      const previous = game.previousTurn([initial, first, "unused"]);
      if (!previous) throw new Error("valid prefix must restore");
      expect(previous.playFen("l9,2;l8,1").kind).toBe("complete");
      expect(previous.toFen()).not.toBe(original);
      expect(previous.takeback().kind).toBe("complete");
      expect(previous.toFen()).toBe(first);
      expect(previous.takeback().kind).toBe("complete");
      expect(previous.toFen()).toBe(initial);
      expect(getEntries).not.toHaveBeenCalled();
    } finally {
      getEntries.mockRestore();
    }
    expect(game.trackingEntries).toEqual(history);
    expect(game.toFen()).toBe(original);
  });

  it("rejects a takeback prefix from a different route to the same position", () => {
    const game = new Game();
    const alternate = new Game();
    const first = "l10,3;l9,2";
    const second = "l10,4;l9,3";
    for (const move of [first, second])
      expect(game.playFen(move).kind).toBe("complete");
    for (const move of [second, first])
      expect(alternate.playFen(move).kind).toBe("complete");
    expect(game.toFen()).toBe(alternate.toFen());
    const prefix = game.takebackFens;
    expect(game.playFen("l10,5;l9,4").kind).toBe("complete");
    const before = game.trackingEntries;
    expect(game.previousTurn(alternate.takebackFens)).toBeUndefined();
    expect(
      game.previousTurn([...prefix.slice(0, 1), ...prefix.slice(2)]),
    ).toBeUndefined();
    expect(game.previousTurn([game.toFen(), ...prefix])).toBeUndefined();
    expect(game.trackingEntries).toEqual(before);

    const valid = game.previousTurn(prefix.slice(1));
    if (!valid) throw new Error("a matching suffix must restore");
    expect(valid.historyVerified).toBe(true);
    expect(valid.takeback().kind).toBe("complete");
    expect(valid.toFen()).toBe(valid.trackingEntries.at(-1)?.fen);
    expect(valid.canTakeback(valid.activeColor)).toBe(false);
  });

  it("does not let a takeback cross the turn boundary even with matching history", () => {
    const game = new Game();
    for (const move of WHITE_TURN) expect(game.playFen(move).kind).toBe("complete");
    const blackStart = game.toFen();
    const whiteEnd = game.trackingEntries.at(-2)?.fen;
    if (!whiteEnd) throw new Error("missing final White position");
    expect(game.playFen(BLACK_TURN[0]).kind).toBe("complete");
    expect(game.previousTurn([whiteEnd, blackStart])).toBeUndefined();
    expect(game.previousTurn([blackStart])?.toFen()).toBe(blackStart);
  });

  it("preserves unverified same-turn snapshots that predate a loaded position", () => {
    const game = new Game();
    const start = game.toFen();
    expect(game.playFen(WHITE_TURN[0]).kind).toBe("complete");
    const loaded = Game.fromFen(game.toFen());
    if (!loaded) throw new Error("position must load");
    expect(loaded.playFen(WHITE_TURN[1]).kind).toBe("complete");
    const branch = loaded.previousTurn(game.takebackFens);
    if (!branch) throw new Error("saved snapshots must restore");
    expect(branch.historyVerified).toBe(false);
    expect(branch.takeback().kind).toBe("complete");
    expect(branch.toFen()).toBe(start);
    expect(branch.playFen("l10,3;l9,2").kind).toBe("complete");
    expect(branch.previousTurn([])?.toFen()).toBe(start);
    expect(branch.historyVerified).toBe(false);
  });

  it("restores the first move from an empty pre-move takeback snapshot", () => {
    const game = new Game();
    const initialFen = game.toFen();
    const takebackFensBeforeMove = game.takebackFens;
    expect(takebackFensBeforeMove).toEqual([]);

    expect(game.playFen("l10,3;l9,2").kind).toBe("complete");
    const previous = game.previousTurn(takebackFensBeforeMove);

    expect(previous?.toFen()).toBe(initialFen);
    expect(previous?.takebackFens).toEqual([]);
  });

  it("applies legal takeback through the same atomic play path", () => {
    const game = new Game();
    expect(game.playFen("l10,3;l9,2").kind).toBe("complete");
    expect(game.playFen("l10,4;l9,3").kind).toBe("complete");
    const beforeTakeback = game.toFen();
    expect(game.canTakeback(Color.White)).toBe(true);
    expect(game.takeback()).toEqual({
      kind: "complete",
      inputFen: "z",
      events: [{ kind: "takeback" }],
    });
    expect(game.toFen()).not.toBe(beforeTakeback);
  });
});

describe("resolveMatch", () => {
  it("returns typed outcomes for ongoing, invalid, and one-invalid states", () => {
    const initial = new Game().toFen();
    expect(
      resolveMatch({
        white: { fen: initial, moves: [] },
        black: { fen: initial, moves: [] },
      }),
    ).toEqual({ kind: "ongoing" });
    expect(
      resolveMatch({
        white: { fen: "invalid", moves: [] },
        black: { fen: "also-invalid", moves: [] },
      }),
    ).toEqual({ kind: "invalid" });
    expect(
      resolveMatch({
        white: { fen: "invalid", moves: [] },
        black: { fen: initial, moves: [] },
      }),
    ).toEqual({ kind: "winner", winner: Color.Black });

    const otherVariant = new Game({
      variant: GameVariant.SwappedManaRows,
    }).toFen();
    expect(
      resolveMatch({
        white: { fen: initial, moves: [] },
        black: { fen: otherVariant, moves: [] },
      }),
    ).toEqual({ kind: "invalid" });
  });

  it("skips history snapshots and stops reading at the winning move", () => {
    const { game, moves } = replayCompleteGame(recordedGame(1));
    const fen = game.toFen();
    const losingMoves = game.winner === Color.White ? moves.black : moves.white;
    appendUnreadableMove(losingMoves);
    const track = vi.spyOn(GameHistory.prototype, "completeEventApplication");
    try {
      expect(
        resolveMatch({
          white: { fen, moves: moves.white },
          black: { fen, moves: moves.black },
        }),
      ).toEqual({ kind: "winner", winner: game.winner });
      expect(track).not.toHaveBeenCalled();
    } finally {
      track.mockRestore();
    }
  });

  it.each(["garbage", "z;l0,0", "z"])("stops reading after invalid %s", (move) => {
    const { game } = replayCompleteGame(recordedGame(1));
    const fen = game.toFen();
    const moves = [move];
    appendUnreadableMove(moves);
    expect(resolveMatch({ white: { fen, moves }, black: { fen, moves: [] } })).toEqual({
      kind: "invalid",
    });
  });

  it("rejects an opening takeback even if a second read would return a legal move", () => {
    const { game, moves } = replayCompleteGame(recordedGame(1));
    const fen = game.toFen();
    let reads = 0;
    Object.defineProperty(moves.white, 0, {
      get: () => (++reads === 1 ? "z" : WHITE_TURN[0]),
    });
    expect(
      resolveMatch({
        white: { fen, moves: moves.white },
        black: { fen, moves: moves.black },
      }),
    ).toEqual({ kind: "invalid" });
    expect(reads).toBe(1);
  });

  it.each([Color.White, Color.Black])(
    "reads each move once for a takeback by %s",
    (color) => {
      const { game, moves } = replayCompleteGame(recordedGame(1));
      const fen = game.toFen();
      const first = color === Color.White ? WHITE_TURN[0] : BLACK_TURN[0];
      moves[color].unshift(first, "z");
      allowOneReadPerMove(moves.white);
      allowOneReadPerMove(moves.black);
      appendUnreadableMove(game.winner === Color.White ? moves.black : moves.white);
      expect(
        resolveMatch({
          white: { fen, moves: moves.white },
          black: { fen, moves: moves.black },
        }),
      ).toEqual({ kind: "winner", winner: game.winner });
    },
  );

  it("validates a terminal complete-game submission", () => {
    const completeGame = recordedGame(1);
    expect(completeGame.gameVariant).toBe("Classic");

    const { game, moves } = replayCompleteGame(completeGame);
    const winningColor = game.winner;
    expect(winningColor).toBeDefined();
    if (winningColor === undefined) {
      throw new Error("complete game must have a winner");
    }

    const initialFen = new Game().toFen();
    const finalFen = game.toFen();
    const submittedFens =
      winningColor === Color.White
        ? { white: finalFen, black: initialFen }
        : { white: initialFen, black: finalFen };
    const expected = { kind: "winner", winner: winningColor } as const;

    expect(
      resolveMatch({
        white: { fen: submittedFens.white, moves: moves.white },
        black: { fen: submittedFens.black, moves: moves.black },
      }),
    ).toEqual(expected);
    expect(
      resolveMatch({
        white: { fen: submittedFens.black, moves: moves.white },
        black: { fen: submittedFens.white, moves: moves.black },
      }),
    ).toEqual({ kind: "invalid" });

    const invalidConsumed = {
      white: [...moves.white],
      black: [...moves.black],
    };
    invalidConsumed[winningColor].splice(-1, 0, "garbage");
    expect(
      resolveMatch({
        white: { fen: submittedFens.white, moves: invalidConsumed.white },
        black: { fen: submittedFens.black, moves: invalidConsumed.black },
      }),
    ).toEqual({ kind: "invalid" });

    const trailingLosing = {
      white: [...moves.white],
      black: [...moves.black],
    };
    const losingColor = winningColor === Color.White ? Color.Black : Color.White;
    trailingLosing[losingColor].push("garbage");
    expect(
      resolveMatch({
        white: { fen: submittedFens.white, moves: trailingLosing.white },
        black: { fen: submittedFens.black, moves: trailingLosing.black },
      }),
    ).toEqual(expected);
  });
});
