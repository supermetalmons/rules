import { MonsGame } from "../engine/game/mons-game.js";
import { Color as EngineColor } from "../engine/model/domain.js";
import { replayInterleavedMoves } from "./replay.js";
import { Color, type MatchResolution, type MatchSubmission } from "./types.js";

/** Validate two independently submitted end states and move histories. */
export function resolveMatch(submission: MatchSubmission): MatchResolution {
  const whiteFen = submission.white.fen;
  const blackFen = submission.black.fen;
  const whiteGame = submittedGame(whiteFen);
  const blackGame = submittedGame(blackFen);

  if (whiteGame === undefined || blackGame === undefined) {
    if (whiteGame === undefined && blackGame === undefined) {
      return { kind: "invalid" };
    }
    return {
      kind: "winner",
      winner: whiteGame === undefined ? Color.Black : Color.White,
    };
  }
  if (whiteGame.variant() !== blackGame.variant()) {
    return { kind: "invalid" };
  }

  if (whiteGame.winnerColor() === undefined && blackGame.winnerColor() === undefined) {
    return { kind: "ongoing" };
  }

  const whiteMoves = submission.white.moves;
  const blackMoves = submission.black.moves;
  const variant = whiteGame.variant();
  const prefix: string[] = [];
  const replay = (withTakebacks: boolean) => {
    const game = MonsGame.forReplay(variant, withTakebacks);
    const result = replayInterleavedMoves(
      game,
      whiteMoves,
      blackMoves,
      (state) => state.winnerColor() === undefined,
      withTakebacks ? { prefix } : { record: prefix },
    );
    return { game, result };
  };
  const first = replay(false);
  const { game, result } =
    first.result.status === "invalid-takeback" ? replay(true) : first;
  const winner = game.winnerColor();
  if (winner === undefined) return { kind: "invalid" };
  const submittedEveryWinnerMove =
    winner === EngineColor.White
      ? result.whiteMovesProcessed === whiteMoves.length
      : result.blackMovesProcessed === blackMoves.length;
  const submittedWinnerFen = winner === EngineColor.White ? whiteFen : blackFen;
  return submittedEveryWinnerMove && submittedWinnerFen === game.fen()
    ? { kind: "winner", winner }
    : { kind: "invalid" };
}

function submittedGame(fen: string): MonsGame | undefined {
  const game = MonsGame.fromFen(fen, false);
  return game?.fen() === fen ? game : undefined;
}
