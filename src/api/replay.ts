import { parseInputArrayFen } from "../engine/codec/input.js";
import { Color, type Input } from "../engine/model/domain.js";
import type { MonsGame } from "../engine/game/mons-game.js";

type ReplayProgress = {
  readonly whiteMovesProcessed: number;
  readonly blackMovesProcessed: number;
};

type InterleavedReplayResult = ReplayProgress & {
  readonly status:
    "complete" | "invalid-move" | "invalid-takeback" | "missing-move" | "stopped";
};

type AfterReplayMove = (game: MonsGame, progress: ReplayProgress) => boolean;

type ReplayBuffer = { record: string[] } | { prefix: readonly string[] };

function parseReplayMove(move: string): Input[] | undefined {
  if (move === "") return undefined;
  return parseInputArrayFen(move);
}

/** Replay color-partitioned move histories in the game's active-color order. */
export function replayInterleavedMoves(
  game: MonsGame,
  whiteMoves: readonly string[],
  blackMoves: readonly string[],
  afterMove?: AfterReplayMove,
  buffer?: ReplayBuffer,
): InterleavedReplayResult {
  const record = buffer && "record" in buffer ? buffer.record : undefined;
  const prefix = buffer && "prefix" in buffer ? buffer.prefix : undefined;
  let whiteMovesProcessed = 0;
  let blackMovesProcessed = 0;

  while (
    whiteMovesProcessed < whiteMoves.length ||
    blackMovesProcessed < blackMoves.length
  ) {
    const whiteTurn = game.activeColor === Color.White;
    const moves = whiteTurn ? whiteMoves : blackMoves;
    const moveIndex = whiteTurn ? whiteMovesProcessed : blackMovesProcessed;
    const ply = whiteMovesProcessed + blackMovesProcessed;
    const move = prefix && ply < prefix.length ? prefix[ply] : moves[moveIndex];
    if (move === undefined) {
      return {
        status: "missing-move",
        whiteMovesProcessed,
        blackMovesProcessed,
      };
    }

    record?.push(move);
    const inputs = parseReplayMove(move);
    if (inputs === undefined) {
      return {
        status: "invalid-move",
        whiteMovesProcessed,
        blackMovesProcessed,
      };
    }
    const output = game.processInput(inputs, false, false);
    if (output.kind !== "events" || output.events.length === 0) {
      return {
        status:
          inputs.length === 1 && inputs[0]?.kind === "takeback"
            ? "invalid-takeback"
            : "invalid-move",
        whiteMovesProcessed,
        blackMovesProcessed,
      };
    }
    if (whiteTurn) {
      whiteMovesProcessed += 1;
    } else {
      blackMovesProcessed += 1;
    }

    const progress = { whiteMovesProcessed, blackMovesProcessed };
    if (afterMove?.(game, progress) === false) {
      return { status: "stopped", ...progress };
    }
  }

  return {
    status: "complete",
    whiteMovesProcessed,
    blackMovesProcessed,
  };
}
