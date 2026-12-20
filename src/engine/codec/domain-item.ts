import {
  Color,
  Consumable,
  SUPERMANA,
  consumableItem,
  createMon,
  manaItem,
  monItem,
  monWithConsumableItem,
  monWithManaItem,
  regularMana,
  type Item,
  type Mana,
  type Mon,
  MonKind,
} from "../model/domain.js";

export function colorFen(color: Color): string {
  return color === Color.White ? "w" : "b";
}

export function monFen(mon: Mon): string {
  if (!Number.isInteger(mon.cooldown) || mon.cooldown < 0 || mon.cooldown > 2) {
    throw new RangeError("mon cooldown must be an integer from 0 through 2");
  }
  const kind = (() => {
    switch (mon.kind) {
      case MonKind.Demon:
        return "e";
      case MonKind.Drainer:
        return "d";
      case MonKind.Angel:
        return "a";
      case MonKind.Spirit:
        return "s";
      case MonKind.Mystic:
        return "y";
    }
  })();
  const colorKind = mon.color === Color.White ? kind.toUpperCase() : kind;
  return `${colorKind}${mon.cooldown}`;
}

export function manaFen(mana: Mana): string {
  if (mana.kind === "supermana") {
    return "U";
  }
  return mana.color === Color.White ? "M" : "m";
}

function consumableFen(consumable: Consumable): string {
  switch (consumable) {
    case Consumable.Potion:
      return "P";
    case Consumable.Bomb:
      return "B";
    case Consumable.BombOrPotion:
      return "Q";
  }
}

export function itemFen(item: Item): string {
  switch (item.kind) {
    case "mon":
      return `${monFen(item.mon)}x`;
    case "mana":
      return `xx${manaFen(item.mana)}`;
    case "mon-with-mana":
      return `${monFen(item.mon)}${manaFen(item.mana)}`;
    case "mon-with-consumable":
      return `${monFen(item.mon)}${consumableFen(item.consumable)}`;
    case "consumable":
      return `xx${consumableFen(item.consumable)}`;
  }
}

function itemCode(fen: string, index: number): number {
  const first = fen.charCodeAt(index);
  const second = fen.charCodeAt(index + 1);
  const third = fen.charCodeAt(index + 2);
  if ((first | second | third) > 127) return -1;
  return (first << 16) | (second << 8) | third;
}

function buildItemTable(): ReadonlyMap<number, Item> {
  const items = new Map<number, Item>();
  const add = (item: Item): void => {
    items.set(itemCode(itemFen(item), 0), item);
  };
  const mana = [regularMana(Color.White), regularMana(Color.Black), SUPERMANA];
  const consumables = Object.values(Consumable);
  for (const value of mana) add(manaItem(value));
  for (const value of consumables) add(consumableItem(value));
  for (const kind of Object.values(MonKind)) {
    for (const color of Object.values(Color)) {
      for (let cooldown = 0; cooldown <= 2; cooldown += 1) {
        const mon = createMon(kind, color, cooldown);
        add(monItem(mon));
        for (const value of mana) add(monWithManaItem(mon, value));
        for (const value of consumables) add(monWithConsumableItem(mon, value));
      }
    }
  }
  return items;
}

let itemsByCode: ReadonlyMap<number, Item> | undefined;

export function parseItemFenAt(fen: string, index: number): Item | undefined {
  itemsByCode ??= buildItemTable();
  return itemsByCode.get(itemCode(fen, index));
}
