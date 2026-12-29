import { BOARD_CELLS, locationIndex } from "../engine/board/geometry.js";
import { inputArrayFen } from "../engine/codec/input.js";
import { FOR_AUTOMOVE_START_INPUT_OPTIONS } from "../engine/game/input-support.js";
import type { MonsGame } from "../engine/game/mons-game.js";
import {
  MAX_INPUTS_PER_MOVE,
  MODIFIER_RANK,
  type Input,
  type Output,
} from "../engine/model/domain.js";
import {
  selectPackedInputs,
  type AutomoveClock,
  type AutomovePreference,
} from "./selector.js";

type AutomoveSuggestion = {
  readonly output: Output;
  readonly inputFen: string;
};

function inputRank(input: Input): number {
  if (input.kind === "takeback") return -1;
  if (input.kind === "location") return locationIndex(input.location);
  return BOARD_CELLS + MODIFIER_RANK[input.modifier];
}

function applyInputs(
  game: MonsGame,
  inputs: readonly Input[],
): Extract<Output, { readonly kind: "events" }> | undefined {
  const output = game.fork().processInput(inputs, false, false);
  return output.kind === "events" ? output : undefined;
}

export function deterministicLegalFallbackInputs(game: MonsGame): Input[] {
  const simulated = game.fork();
  const options = FOR_AUTOMOVE_START_INPUT_OPTIONS;
  const inputs: Input[] = [];
  const findCompletion = (): boolean => {
    const output =
      inputs.length === 0
        ? simulated.processInputWithStartOptions(inputs, true, false, options)
        : simulated.inspectInputGrammar(inputs, options);
    if (output.kind === "invalid-input") return false;
    if (output.kind === "events") {
      return inputs.length > 0 && applyInputs(simulated, inputs) !== undefined;
    }
    if (inputs.length === MAX_INPUTS_PER_MOVE) return false;

    const choices: Input[] =
      output.kind === "locations-to-start-from"
        ? output.locations.map((location) => ({ kind: "location", location }))
        : output.nextInputs.map(({ input }) => input);
    for (const choice of choices.sort((a, b) => inputRank(a) - inputRank(b))) {
      inputs.push(choice);
      if (findCompletion()) return true;
      inputs.pop();
    }
    return false;
  };

  return findCompletion() ? inputs : [];
}

export function suggestMove(
  game: MonsGame,
  preference: AutomovePreference,
  clock?: AutomoveClock,
): AutomoveSuggestion {
  const sourceFen = game.fen();
  const selected = selectPackedInputs(game, preference, clock);
  let inputs =
    selected.kind === "selected"
      ? selected.inputs
      : deterministicLegalFallbackInputs(game);
  let output = applyInputs(game, inputs);
  if (output === undefined && selected.kind === "selected") {
    inputs = deterministicLegalFallbackInputs(game);
    output = applyInputs(game, inputs);
  }
  if (game.fen() !== sourceFen) {
    throw new Error("automove suggestion mutated its source game");
  }
  return output === undefined
    ? { output: { kind: "invalid-input" }, inputFen: "" }
    : { output, inputFen: inputArrayFen(inputs) };
}
