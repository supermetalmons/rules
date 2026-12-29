import { BOARD_CELLS, locationIndex, type Location } from "../board/geometry.js";
import {
  MODIFIER_RANK,
  NextInputKind,
  inputChainKey,
  inputEquals,
  type Input,
  type NextInput,
  type Output,
} from "../model/domain.js";
import { canApplyRulesEvents } from "../rules/event-reducer.js";
import {
  canPlayerMoveMana,
  shouldSuggestRegularManaStarts,
} from "../rules/legality.js";
import type { RulesState } from "../rules/state.js";
import {
  compilePickup,
  compileSecondInput,
  compileThirdInput,
} from "./event-compilation.js";
import { generateSecondInputOptions } from "./input-options.js";
import { firstOptionFromEachKindGroup } from "./input-support.js";
import { RulesQueryCache } from "./query-cache.js";

export type InputIntent = "play" | "inspect" | "hint";
type Resolution = InputIntent | "grammar";

export class InputResolver {
  readonly #state: RulesState;
  readonly #cache = new RulesQueryCache();

  public constructor(state: RulesState) {
    this.#state = state;
  }

  public invalidate(): void {
    this.#cache.invalidate();
  }

  public resolve(input: readonly Input[], intent: InputIntent): Output {
    if (input.length !== 0) return this.#staged(input, intent);
    const cached = this.#cache.getStartSuggestion();
    if (cached) return cached;
    const result = this.#starts();
    this.#cache.setStartSuggestion(result);
    return result;
  }

  #starts(): Output {
    const { board, activeColor } = this.#state;
    const locations: Location[] = [];
    let hasOpenStep = false;
    for (const location of board.allMonsLocations(activeColor)) {
      const result = this.#staged([{ kind: "location", location }], "hint");
      if (result.kind !== "next-input-options") continue;
      locations.push(location);
      const first = result.nextInputs[0];
      if (
        !hasOpenStep &&
        first?.kind === NextInputKind.MonMove &&
        first.input.kind === "location" &&
        !board.get(first.input.location)
      ) {
        hasOpenStep = true;
      }
    }

    if (canPlayerMoveMana(this.#state)) {
      const offerMana = shouldSuggestRegularManaStarts(
        this.#state,
        locations.length > 0,
        false,
      );
      if (
        !offerMana &&
        !hasOpenStep &&
        !locations.some((location) =>
          this.#hasCompletion([{ kind: "location", location }]),
        )
      ) {
        locations.length = 0;
      }
      if (offerMana || !locations.length) {
        for (const location of board.allFreeRegularManaLocations(activeColor)) {
          const result = this.#staged([{ kind: "location", location }], "hint");
          if (result.kind === "next-input-options") locations.push(location);
        }
      }
    }
    return locations.length
      ? { kind: "locations-to-start-from", locations }
      : { kind: "invalid-input" };
  }

  #hasCompletion(input: Input[]): boolean {
    const key = inputChainKey(input);
    const cached = this.#cache.getCompletionViability(key);
    if (cached !== undefined) return cached;
    const result = this.#staged(input, "grammar");
    const valid =
      result.kind === "events"
        ? canApplyRulesEvents(this.#state, result.events)
        : result.kind === "next-input-options" &&
          result.nextInputs.some((option) =>
            this.#hasCompletion([...input, option.input]),
          );
    this.#cache.setCompletionViability(key, valid);
    return valid;
  }

  #options(prefix: readonly Input[], choices: NextInput[], mode: Resolution): Output {
    const state = this.#state;
    const atCapacity =
      state.turnNumber === Number.MAX_SAFE_INTEGER ||
      state.whitePotionsCount === Number.MAX_SAFE_INTEGER ||
      state.blackPotionsCount === Number.MAX_SAFE_INTEGER;
    let nextInputs = choices;
    if (mode !== "grammar" && atCapacity) {
      const viable = (choice: NextInput) =>
        this.#hasCompletion([...prefix, choice.input]);
      if (mode === "hint") {
        const first = choices.find(viable);
        nextInputs = first ? [first] : [];
      } else {
        nextInputs = choices.filter(viable);
      }
    } else if (mode === "hint" && prefix.length === 1) {
      nextInputs = firstOptionFromEachKindGroup(choices);
    }
    return nextInputs.length
      ? { kind: "next-input-options", nextInputs }
      : { kind: "invalid-input" };
  }

  #staged(input: readonly Input[], mode: Resolution): Output {
    const first = input[0];
    const second = input[1];
    if (first?.kind !== "location" || (second && second.kind !== "location"))
      return { kind: "invalid-input" };
    const board = this.#state.board;
    const start = first.location;
    const item = board.get(start);
    if (!item) return { kind: "invalid-input" };

    const remember = mode !== "play";
    const startKey = locationIndex(start);
    let options = this.#cache.getSecondInputOptions(startKey);
    if (!options) {
      options = generateSecondInputOptions(
        this.#state,
        start,
        item,
        remember ? undefined : second?.location,
      );
      if (remember) this.#cache.setSecondInputOptions(startKey, options);
    }
    if (!second) return this.#options(input, options, mode);
    const selected = options.find((option) => inputEquals(option.input, second));
    if (!selected) return { kind: "invalid-input" };

    const target = second.location;
    const pairKey = startKey * BOARD_CELLS + locationIndex(target);
    let pair = this.#cache.lookupSecondStage(pairKey);
    if (!pair) {
      pair = compileSecondInput(board, selected.kind, item, start, target);
      if (remember) this.#cache.setSecondStage(pairKey, pair);
    }
    const third = input[2];
    if (pair.kind !== "pending") return third ? { kind: "invalid-input" } : pair;
    if (!third) return this.#options(input, pair.options, mode);
    const choice = pair.options.find((option) => inputEquals(option.input, third));
    if (!choice || third.kind === "takeback") return { kind: "invalid-input" };

    const code =
      third.kind === "location"
        ? locationIndex(third.location)
        : BOARD_CELLS + MODIFIER_RANK[third.modifier];
    const tripleKey = pairKey * (BOARD_CELLS + 2) + code;
    let triple = this.#cache.lookupThirdStage(tripleKey);
    if (!triple) {
      triple = compileThirdInput(board, choice, item, start, target);
      if (remember) this.#cache.setThirdStage(tripleKey, triple);
    }

    const fourth = input[3];
    if (triple.kind === "invalid-input") return triple;
    if (triple.kind === "ignored-demon-step") {
      return fourth
        ? { kind: "invalid-input" }
        : { kind: "events", events: pair.events };
    }
    const events = pair.events;
    events.push(...triple.events);
    if (triple.kind === "events")
      return fourth ? { kind: "invalid-input" } : { kind: "events", events };
    if (!fourth) return this.#options(input, triple.options, mode);

    const modifier = triple.options.find((option) => inputEquals(option.input, fourth));
    if (!modifier || third.kind !== "location") return { kind: "invalid-input" };
    const pickup = compilePickup(modifier, third.location);
    if (!pickup) return { kind: "invalid-input" };
    events.push(pickup);
    return { kind: "events", events };
  }
}
