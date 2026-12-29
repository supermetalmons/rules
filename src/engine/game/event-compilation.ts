import { nearbyLocations, type Location } from "../board/geometry.js";
import type { Board } from "../board/storage.js";
import {
  Consumable,
  Modifier,
  MonKind,
  NextInputKind,
  itemConsumable,
  itemMana,
  itemMon,
  type Event,
  type Item,
  type NextInput,
} from "../model/domain.js";
import {
  regularSquareForMovement,
  spiritDestinationItemAllowed,
} from "../rules/legality.js";
import { nextInput, nextInputsFromLocations } from "./input-support.js";

type Invalid = { readonly kind: "invalid-input" };
type Complete = { readonly kind: "events"; readonly events: Event[] };
type Pending = {
  readonly kind: "pending";
  readonly events: Event[];
  readonly options: NextInput[];
};
export type SecondStage = Invalid | Complete | Pending;
export type ThirdStage = SecondStage | { readonly kind: "ignored-demon-step" };

function consumableChoices(events: Event[], actor: Item): Pending {
  return {
    kind: "pending",
    events,
    options: [
      nextInput(
        { kind: "modifier", modifier: Modifier.SelectBomb },
        NextInputKind.SelectConsumable,
        actor,
      ),
      nextInput(
        { kind: "modifier", modifier: Modifier.SelectPotion },
        NextInputKind.SelectConsumable,
        actor,
      ),
    ],
  };
}

export function compilePickup(choice: NextInput, at: Location): Event | undefined {
  const { actorMonItem, input } = choice;
  if (
    choice.kind !== NextInputKind.SelectConsumable ||
    !actorMonItem ||
    input.kind !== "modifier"
  )
    return undefined;
  const mon = itemMon(actorMonItem);
  if (!mon) return undefined;
  switch (input.modifier) {
    case Modifier.SelectBomb:
      return { kind: "pickup-bomb", by: mon, at };
    case Modifier.SelectPotion:
      return { kind: "pickup-potion", by: actorMonItem, at };
  }
}

function relocation(
  board: Board,
  item: Item,
  from: Location,
  to: Location,
  movement: Event,
): SecondStage {
  const events = [movement];
  const destination = board.get(to);
  const mana = itemMana(item);
  const mon = itemMon(item);
  if (destination) {
    if (destination.kind === "mana" && mon && !itemConsumable(item)) {
      if (mana) events.push({ kind: "mana-dropped", mana, at: from });
      events.push({ kind: "pickup-mana", mana: destination.mana, by: mon, at: to });
    } else if (destination.kind === "mon" && item.kind === "mana") {
      events.push({
        kind: "pickup-mana",
        mana: item.mana,
        by: destination.mon,
        at: to,
      });
    } else {
      const token = item.kind === "consumable" ? item : destination;
      const actor = item.kind === "consumable" ? destination : item;
      if (
        token.kind !== "consumable" ||
        token.consumable !== Consumable.BombOrPotion ||
        !itemMon(actor)
      )
        return { kind: "invalid-input" };
      if (actor.kind === "mon") return consumableChoices(events, actor);
      events.push({ kind: "pickup-potion", by: actor, at: to });
    }
  }
  if (mana && board.squareAt(to).kind === "mana-pool") {
    events.push({ kind: "mana-scored", mana, at: to });
  }
  return { kind: "events", events };
}

type Attack = Extract<
  Event,
  { kind: "mystic-action" | "demon-action" | "bomb-attack" }
>;

function attack(board: Board, action: Attack): SecondStage {
  const { to } = action;
  const target = board.get(to);
  const defender = target && itemMon(target);
  if (!target || !defender) return { kind: "invalid-input" };
  const events: Event[] = [
    action,
    { kind: "mon-fainted", mon: defender, from: to, to: board.base(defender) },
  ];
  const mana = itemMana(target);
  if (mana?.kind === "regular") {
    events.push({ kind: "mana-dropped", mana, at: to });
  } else if (mana) {
    events.push({
      kind: "supermana-back-to-base",
      from: to,
      to: board.supermanaBase(),
    });
  }
  if (target.kind === "mon-with-consumable") {
    if (target.consumable !== Consumable.Bomb) return { kind: "invalid-input" };
    events.push({ kind: "bomb-explosion", at: to });
    if (action.kind === "demon-action") {
      events.push({
        kind: "mon-fainted",
        mon: action.demon,
        from: to,
        to: board.base(action.demon),
      });
    }
    return { kind: "events", events };
  }

  if (
    action.kind === "demon-action" &&
    (mana?.kind === "regular" || !regularSquareForMovement(board.squareAt(to)))
  ) {
    const options = nextInputsFromLocations(
      nearbyLocations(to),
      NextInputKind.DemonAdditionalStep,
      undefined,
      (at) => {
        const item = board.get(at);
        if (item && item.kind !== "consumable") return false;
        const square = board.squareAt(at);
        return (
          regularSquareForMovement(square) ||
          (square.kind === "mon-base" &&
            square.monKind === action.demon.kind &&
            square.color === action.demon.color)
        );
      },
    );
    if (options.length) return { kind: "pending", events, options };
  }
  return { kind: "events", events };
}

function spiritDestinations(board: Board, from: Location): SecondStage {
  const item = board.get(from);
  if (!item) return { kind: "invalid-input" };
  const mon = itemMon(item);
  const mana = itemMana(item);
  const options = nextInputsFromLocations(
    nearbyLocations(from),
    NextInputKind.SpiritTargetMove,
    undefined,
    (at) => {
      const destination = board.get(at);
      if (!spiritDestinationItemAllowed(item, destination)) return false;
      const square = board.squareAt(at);
      switch (square.kind) {
        case "supermana-base":
          return (
            mana?.kind === "supermana" ||
            (mon?.kind === MonKind.Drainer &&
              ((!mana && !destination) ||
                (destination?.kind === "mana" &&
                  destination.mana.kind === "supermana")))
          );
        case "mon-base":
          return (
            mon?.kind === square.monKind &&
            mon.color === square.color &&
            !mana &&
            itemConsumable(item) === undefined
          );
        default:
          return true;
      }
    },
  );
  return options.length
    ? { kind: "pending", events: [], options }
    : { kind: "invalid-input" };
}

export function compileSecondInput(
  board: Board,
  kind: NextInputKind,
  item: Item,
  from: Location,
  to: Location,
): SecondStage {
  switch (kind) {
    case NextInputKind.MonMove:
      if (!itemMon(item)) return { kind: "invalid-input" };
      return relocation(board, item, from, to, { kind: "mon-move", item, from, to });
    case NextInputKind.ManaMove:
      if (item.kind !== "mana") return { kind: "invalid-input" };
      return relocation(board, item, from, to, {
        kind: "mana-move",
        mana: item.mana,
        from,
        to,
      });
    case NextInputKind.MysticAction:
      if (item.kind !== "mon") return { kind: "invalid-input" };
      return attack(board, { kind: "mystic-action", mystic: item.mon, from, to });
    case NextInputKind.DemonAction:
      if (item.kind !== "mon") return { kind: "invalid-input" };
      return attack(board, { kind: "demon-action", demon: item.mon, from, to });
    case NextInputKind.BombAttack: {
      const by = itemMon(item);
      if (!by) return { kind: "invalid-input" };
      return attack(board, { kind: "bomb-attack", by, from, to });
    }
    case NextInputKind.SpiritTargetCapture:
      return spiritDestinations(board, to);
    default:
      return { kind: "invalid-input" };
  }
}

export function compileThirdInput(
  board: Board,
  choice: NextInput,
  actor: Item,
  start: Location,
  target: Location,
): ThirdStage {
  const { input } = choice;
  switch (choice.kind) {
    case NextInputKind.SpiritTargetMove: {
      const item = board.get(target);
      if (input.kind !== "location" || !item) return { kind: "invalid-input" };
      return relocation(board, item, target, input.location, {
        kind: "spirit-target-move",
        item,
        from: target,
        to: input.location,
        by: start,
      });
    }
    case NextInputKind.DemonAdditionalStep: {
      const demon = itemMon(actor);
      if (!demon || input.kind !== "location") return { kind: "invalid-input" };
      const to = input.location;
      const destination = board.get(to);
      const events: Event[] = [
        { kind: "demon-additional-step", demon, from: target, to },
      ];
      if (destination?.kind !== "consumable") return { kind: "events", events };
      if (destination.consumable !== Consumable.BombOrPotion)
        return { kind: "ignored-demon-step" };
      return consumableChoices(events, actor);
    }
    case NextInputKind.SelectConsumable: {
      const pickup = compilePickup(choice, target);
      return pickup ? { kind: "events", events: [pickup] } : { kind: "invalid-input" };
    }
    default:
      return { kind: "invalid-input" };
  }
}
