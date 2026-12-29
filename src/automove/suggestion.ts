import { BOARD_CELLS, locationIndex, type Location } from "../engine/board/geometry.js";
import type { MonsGame } from "../engine/game/mons-game.js";
import {
  MAX_INPUTS_PER_MOVE,
  MODIFIER_RANK,
  type Event,
  type Input,
} from "../engine/model/domain.js";
import {
  canPlayerMoveMana,
  shouldSuggestRegularManaStarts,
} from "../engine/rules/legality.js";
import {
  selectPackedInputs,
  type AutomoveClock,
  type AutomovePreference,
} from "./selector.js";

type Suggestion = {
  readonly inputs: readonly Input[];
  readonly events: readonly Event[];
};

function inputRank(input: Input): number {
  if (input.kind === "takeback") return -1;
  if (input.kind === "location") return locationIndex(input.location);
  return BOARD_CELLS + MODIFIER_RANK[input.modifier];
}

export function deterministicLegalFallback(game: MonsGame): Suggestion | undefined {
  const simulation = game.fork();
  const inputs: Input[] = [];
  const complete = (input: Input): Suggestion | undefined => {
    inputs.push(input);
    const result = simulation.processInput(inputs);
    if (result.kind === "events") return { inputs, events: result.events };
    if (result.kind === "next-input-options" && inputs.length < MAX_INPUTS_PER_MOVE) {
      const choices = result.nextInputs.map((option) => option.input);
      for (const choice of choices.sort((a, b) => inputRank(a) - inputRank(b))) {
        const move = complete(choice);
        if (move) return move;
      }
    }
    inputs.pop();
    return undefined;
  };

  const tryStarts = (starts: Location[]) => {
    for (const location of starts.sort((a, b) => locationIndex(a) - locationIndex(b))) {
      const move = complete({ kind: "location", location });
      if (move) return move;
    }
    return undefined;
  };
  const { board, activeColor } = simulation;
  const mons = board.allMonsLocations(activeColor);
  if (!canPlayerMoveMana(simulation)) return tryStarts(mons);
  const mana = board.allFreeRegularManaLocations(activeColor);
  // Start hints determine priority only. A suggested Spirit target can have no landing.
  if (shouldSuggestRegularManaStarts(simulation, true, true))
    return tryStarts([...mons, ...mana]);
  return tryStarts(mons) ?? tryStarts(mana);
}

export function suggestMove(
  game: MonsGame,
  preference: AutomovePreference,
  clock?: AutomoveClock,
): Suggestion | undefined {
  const sourceFen = game.fen();
  const selected = selectPackedInputs(game, preference, clock);
  let suggestion: Suggestion | undefined;
  if (selected.kind === "selected") {
    const result = game.fork().processInput(selected.inputs);
    if (result.kind === "events")
      suggestion = { inputs: selected.inputs, events: result.events };
  }
  suggestion ??= deterministicLegalFallback(game);
  if (game.fen() !== sourceFen) {
    throw new Error("automove suggestion mutated its source game");
  }
  return suggestion;
}
