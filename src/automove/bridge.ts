import { Consumable, Modifier, type Mana } from "../api/types.js";
import {
  MON_KIND_IDS,
  colorId,
  itemConsumable,
  itemMana,
  itemMon,
  type Input,
} from "../engine/model/domain.js";
import type { MonsGame } from "../engine/game/mons-game.js";
import { BOARD_CELLS, fromLocationIndex } from "../engine/board/geometry.js";
import { isFastWorkspaceAllocationFailure, allocateWorkspace } from "./allocation.js";
import {
  CONS_BOMB,
  CONS_BOTH,
  CONS_POTION,
  MANA_BLACK,
  MANA_SUPER,
  MANA_WHITE,
  fastMonCellFromMon,
  fastSquaresForVariant,
  makeConsumableCell,
  makeManaCell,
  monId,
} from "./board.js";
import {
  AUX_NONE,
  MOD_BOMB,
  MOD_POTION,
  MOVE_DEMON,
  MOVE_MON,
  MOVE_SPIRIT,
  moveAux,
  moveFrom,
  moveModifier,
  moveTo,
  moveType,
  type FastPosition,
} from "./state.js";

function consumableCode(consumable: Consumable): number {
  switch (consumable) {
    case Consumable.Bomb:
      return CONS_BOMB;
    case Consumable.Potion:
      return CONS_POTION;
    case Consumable.BombOrPotion:
      return CONS_BOTH;
  }
}

function manaCode(mana: Mana): number {
  if (mana.kind === "supermana") return MANA_SUPER;
  return colorId(mana.color) === 0 ? MANA_WHITE : MANA_BLACK;
}

const INT32_MAX = 0x7fff_ffff;

/** Returns false for unsupported states without modifying the destination. */
export function tryLoadPosition(
  position: FastPosition,
  game: MonsGame,
  maxDepth: number,
): boolean {
  if (!Number.isSafeInteger(maxDepth) || maxDepth < 0) return false;
  if (
    game.whitePotionsCount > INT32_MAX - maxDepth ||
    game.blackPotionsCount > INT32_MAX - maxDepth ||
    game.turnNumber > Number.MAX_SAFE_INTEGER - maxDepth
  ) {
    return false;
  }

  try {
    return loadPosition(position, game);
  } catch (error) {
    if (isFastWorkspaceAllocationFailure(error)) return false;
    throw error;
  }
}

function loadPosition(position: FastPosition, game: MonsGame): boolean {
  const cells = allocateWorkspace(() => new Uint16Array(BOARD_CELLS));
  const seen = allocateWorkspace(() => new Uint8Array(position.monLocations.length));
  let manaCount = 0;
  const items = game.board.items;
  for (let index = 0; index < BOARD_CELLS; index += 1) {
    const item = items[index];
    if (item === undefined) continue;
    const mon = itemMon(item);
    const carried = itemMana(item);
    const token = itemConsumable(item);
    const mana = carried ? manaCode(carried) : 0;
    const consumable = token === undefined ? 0 : consumableCode(token);
    if (mana && ++manaCount > position.manaIndices.length) return false;
    if (mon) {
      const id = monId(MON_KIND_IDS[mon.kind], colorId(mon.color));
      if (seen[id] !== 0) return false;
      seen[id] = 1;
      cells[index] = fastMonCellFromMon(mon, mana, consumable);
    } else cells[index] = mana ? makeManaCell(mana) : makeConsumableCell(consumable);
  }
  position.reset({
    cells,
    squares: fastSquaresForVariant(game.variant()),
    whiteScore: game.whiteScore,
    blackScore: game.blackScore,
    active: colorId(game.activeColor),
    monsMoves: game.monsMovesCount,
    manaMoves: game.manaMovesCount,
    actionsUsed: game.actionsUsedCount,
    potions: [game.whitePotionsCount, game.blackPotionsCount],
    firstTurn: game.isFirstTurn(),
  });
  return true;
}

function locationInput(index: number): Input {
  return { kind: "location", location: fromLocationIndex(index) };
}

function modifierInput(modifier: number): Input {
  return {
    kind: "modifier",
    modifier: modifier === MOD_BOMB ? Modifier.SelectBomb : Modifier.SelectPotion,
  };
}

export function moveToInputs(move: number): Input[] {
  const type = moveType(move);
  const inputs: Input[] = [locationInput(moveFrom(move)), locationInput(moveTo(move))];
  if (type === MOVE_SPIRIT || (type === MOVE_DEMON && moveAux(move) !== AUX_NONE)) {
    inputs.push(locationInput(moveAux(move)));
  }
  const modifier = moveModifier(move);
  if (modifier === MOD_BOMB || modifier === MOD_POTION) {
    if (type === MOVE_MON || type === MOVE_DEMON || type === MOVE_SPIRIT) {
      inputs.push(modifierInput(modifier));
    }
  }
  return inputs;
}
