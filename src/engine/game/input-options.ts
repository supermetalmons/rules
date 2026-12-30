import type { Board } from "../board/storage.js";
import {
  bombReachableLocations,
  demonReachableLocations,
  locationBetween,
  mysticReachableLocations,
  nearbyLocations,
  spiritReachableLocations,
  type Location,
} from "../board/geometry.js";
import {
  Consumable,
  MonKind,
  NextInputKind,
  isMonFainted,
  isSpiritTargetAllowed,
  itemMon,
  otherColor,
  type Item,
  type Mon,
  type NextInput,
} from "../model/domain.js";
import {
  nextInputsFromLocations,
  isLocationGuardedByAngelLocation,
} from "./input-support.js";
import {
  canPlayerMoveMana,
  canPlayerMoveMon,
  canPlayerUseAction,
  regularManaMoveDestinationAllowed,
  regularSquareForMovement,
  spiritDestinationAllowed,
} from "../rules/legality.js";
import type { RulesState } from "../rules/state.js";

type MonItem = Extract<Item, { mon: Mon }>;

function monDestinationAllowed(board: Board, mover: MonItem, to: Location): boolean {
  const item = board.get(to);
  if (item && itemMon(item)) return false;
  if (item?.kind === "consumable" && item.consumable !== Consumable.BombOrPotion)
    return false;
  const square = board.squareAt(to);
  if (mover.kind === "mon-with-consumable") {
    return item ? item.kind === "consumable" : regularSquareForMovement(square);
  }
  if (mover.kind === "mon-with-mana") {
    return (
      item !== undefined ||
      regularSquareForMovement(square) ||
      (square.kind === "supermana-base" && mover.mana.kind === "supermana")
    );
  }

  const { mon } = mover;
  if (item?.kind === "mana" && mon.kind !== MonKind.Drainer) return false;
  if (square.kind === "mon-base") {
    return square.monKind === mon.kind && square.color === mon.color;
  }
  if (square.kind === "supermana-base") {
    return (
      mon.kind === MonKind.Drainer &&
      (!item || (item.kind === "mana" && item.mana.kind === "supermana"))
    );
  }
  return true;
}

function attackOptions(
  board: Board,
  mon: Mon,
  from: Location,
  specific: Location | undefined,
  kind:
    | typeof NextInputKind.BombAttack
    | typeof NextInputKind.DemonAction
    | typeof NextInputKind.MysticAction,
): NextInput[] {
  const demon = kind === NextInputKind.DemonAction;
  const bomb = kind === NextInputKind.BombAttack;
  const guard = bomb ? undefined : board.findAwakeAngel(otherColor(mon.color));
  const targets = bomb
    ? bombReachableLocations(from)
    : demon
      ? demonReachableLocations(from)
      : mysticReachableLocations(from);
  return nextInputsFromLocations(targets, kind, specific, (at) => {
    const item = board.get(at);
    const target = item && itemMon(item);
    if (!target || target.color === mon.color || isMonFainted(target)) return false;
    if (item.kind === "mon-with-consumable" && item.consumable !== Consumable.Bomb)
      return false;
    if (isLocationGuardedByAngelLocation(guard, at)) return false;
    if (!demon) return true;
    const between = locationBetween(from, at);
    return !board.get(between) && regularSquareForMovement(board.squareAt(between));
  });
}

export function generateSecondInputOptions(
  state: RulesState,
  from: Location,
  item: Item,
  specific: Location | undefined,
): NextInput[] {
  const { board, activeColor } = state;
  if (item.kind === "consumable") return [];
  if (item.kind === "mana") {
    if (
      item.mana.kind !== "regular" ||
      item.mana.color !== activeColor ||
      !canPlayerMoveMana(state)
    )
      return [];
    return nextInputsFromLocations(
      nearbyLocations(from),
      NextInputKind.ManaMove,
      specific,
      (at) => regularManaMoveDestinationAllowed(board, at),
    );
  }

  const { mon } = item;
  if (mon.color !== activeColor || (item.kind === "mon" && isMonFainted(mon)))
    return [];
  const options = canPlayerMoveMon(state)
    ? nextInputsFromLocations(
        nearbyLocations(from),
        NextInputKind.MonMove,
        specific,
        (at) => monDestinationAllowed(board, item, at),
      )
    : [];
  if (specific && options.length) return options;
  if (item.kind === "mon-with-consumable" && item.consumable === Consumable.Bomb) {
    options.push(
      ...attackOptions(board, mon, from, specific, NextInputKind.BombAttack),
    );
  }
  if (
    item.kind !== "mon" ||
    !canPlayerUseAction(state) ||
    board.squareAt(from).kind === "mon-base"
  ) {
    return options;
  }
  switch (mon.kind) {
    case MonKind.Mystic:
      options.push(
        ...attackOptions(board, mon, from, specific, NextInputKind.MysticAction),
      );
      break;
    case MonKind.Demon:
      options.push(
        ...attackOptions(board, mon, from, specific, NextInputKind.DemonAction),
      );
      break;
    case MonKind.Spirit:
      options.push(
        ...nextInputsFromLocations(
          spiritReachableLocations(from),
          NextInputKind.SpiritTargetCapture,
          specific,
          (at) => {
            const target = board.get(at);
            if (!target || !isSpiritTargetAllowed(target)) return false;
            return (
              specific !== undefined ||
              nearbyLocations(at).some((to) =>
                spiritDestinationAllowed(board, target, to),
              )
            );
          },
        ),
      );
      break;
  }
  return options;
}
