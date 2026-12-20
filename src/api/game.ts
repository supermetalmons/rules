import { suggestMove as suggestAutomove } from "../automove/suggestion.js";
import { parseInputArrayFen } from "../engine/codec/input.js";
import { fromEngineEvent, fromEngineInput } from "./conversions.js";
import { engineOf, gameFromFen, previousGame, Game as RulesGame } from "./rules.js";
import type { MoveSuggestion } from "./types.js";

type StrategicPreference = "fast" | "normal" | "pro";

export class Game extends RulesGame {
  public static override fromFen(fen: string): Game | undefined {
    return gameFromFen(Game, fen);
  }

  public override previousTurn(takebackFens: readonly string[]): Game | undefined {
    return previousGame(Game, engineOf(this), takebackFens);
  }

  public suggestMove(preference: StrategicPreference): MoveSuggestion | undefined {
    if (!isAutomovePreference(preference)) {
      throw new TypeError(`unsupported automove preference: ${String(preference)}`);
    }
    const suggestion = suggestAutomove(engineOf(this), preference);
    if (suggestion.output.kind !== "events") {
      return undefined;
    }
    const engineInputs = parseInputArrayFen(suggestion.inputFen);
    if (engineInputs === undefined) {
      return undefined;
    }
    return {
      inputs: engineInputs.map(fromEngineInput),
      inputFen: suggestion.inputFen,
      events: suggestion.output.events.map(fromEngineEvent),
    };
  }
}

function isAutomovePreference(value: unknown): value is StrategicPreference {
  return value === "fast" || value === "normal" || value === "pro";
}
