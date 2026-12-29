import { MONS_MOVES_PER_TURN } from "../engine/board/config.js";
import {
  BOARD_CENTER_INDEX,
  BOARD_CELLS,
  BOARD_SIZE,
} from "../engine/board/geometry.js";
import {
  CONS_BOMB,
  CONS_BOTH,
  COLOR_COUNT,
  KIND_ANGEL,
  KIND_DEMON,
  KIND_DRAINER,
  KIND_SPIRIT,
  MANA_BLACK,
  MANA_WHITE,
  MON_ID_COUNT,
  NEAREST_POOL,
  POOL_DISTANCE,
  SUPERMANA_BASE_INDEX,
  cellConsumable,
  cellCooldown,
  cellMana,
  cellMonColor,
  chebyshev,
  i32,
  makeConsumableCell,
  monId,
  u16,
  u8,
} from "./board.js";
import { estimatedAttackSteps } from "./evaluation.js";
import {
  awakeAngelGuards,
  manaMoveAllowed,
  pickupDistance,
  type FastPosition,
} from "./state.js";

export function angelCentrality(position: FastPosition, color: number): number {
  const angel = i32(position.monLocations, monId(KIND_ANGEL, color));
  if (angel < 0 || cellCooldown(u16(position.cells, angel)) !== 0) return 0;
  return BOARD_CENTER_INDEX - chebyshev(angel, SUPERMANA_BASE_INDEX);
}

export function resourceLead(p: FastPosition, items: boolean, handoff: boolean) {
  const { active, cells, potions, monLocations } = p;
  const potion = handoff ? 7_800 : 8_300;
  let lead = potion * (i32(potions, active) - i32(potions, active ^ 1));
  if (!items) return lead;
  const bomb = handoff ? 5_250 : 4_100;
  for (let id = 0; id < monLocations.length; id++) {
    if (cellConsumable(u16(cells, i32(monLocations, id))) === CONS_BOMB)
      lead += (id & 1) === active ? bomb : -bomb;
  }
  const token = makeConsumableCell(CONS_BOTH);
  const step = handoff ? 900 : 1_300;
  for (let i = cells.indexOf(token); i >= 0; i = cells.indexOf(token, i + 1))
    lead += step * (pickupDistance(p, active ^ 1, i) - pickupDistance(p, active, i));
  return lead;
}

const MANA_PROGRESS = [0, 3_350, 1_400, 1_200, 320, -180];
const DEVELOPMENT = [400, 0, 980, 806, 380];

const homeRank = (index: number) => Math.trunc(index / BOARD_SIZE) - BOARD_CENTER_INDEX;

export function bothDrainersPresent({ monLocations }: FastPosition): boolean {
  const white = monId(KIND_DRAINER, 0);
  const black = monId(KIND_DRAINER, 1);
  return i32(monLocations, white) >= 0 && i32(monLocations, black) >= 0;
}

// Store White's contribution minus Black's. The signed home-rank term
// already changes direction when the sides exchange ends of the board.
const MANA_DEVELOPMENT = Int16Array.from(
  { length: COLOR_COUNT * BOARD_CELLS },
  (_, slot) => {
    const index = slot % BOARD_CELLS;
    const sign = slot < BOARD_CELLS ? 1 : -1;
    return (
      sign * (MANA_PROGRESS[u8(POOL_DISTANCE, index)] ?? 0) + 760 * homeRank(index)
    );
  },
);

const MON_DEVELOPMENT = Int16Array.from(
  { length: MON_ID_COUNT * BOARD_CELLS },
  (_, slot) => {
    const id = Math.trunc(slot / BOARD_CELLS);
    const kind = Math.trunc(id / COLOR_COUNT);
    const index = slot % BOARD_CELLS;
    const sign = id % COLOR_COUNT === 0 ? 1 : -1;
    const distance = chebyshev(index, SUPERMANA_BASE_INDEX);
    const central = sign * (DEVELOPMENT[kind] ?? 0) * (BOARD_CENTER_INDEX - distance);
    return kind === KIND_DEMON ? central - 200 * homeRank(index) : central;
  },
);

function drainerValue(cell: number, color: number, own: number, other: number): number {
  const mana = cellMana(cell);
  let value = 0;
  if (cellCooldown(cell) <= 1 && !cellConsumable(cell))
    value += (12 - own) * 360 + (12 - other) * 1_200;
  if (mana) value += mana === color + 1 ? 2_800 : 4_280;
  return value;
}

export function setupLead(p: FastPosition): number {
  const { cells, monLocations, manaIndices } = p;
  const white = i32(monLocations, monId(KIND_DRAINER, 0));
  const black = i32(monLocations, monId(KIND_DRAINER, 1));
  let lead = (p.whiteScore - p.blackScore) * 7_700;
  let whiteOwn = 12;
  let whiteOther = 12;
  let blackOwn = 12;
  let blackOther = 12;
  for (let i = 0; i < p.manaCount; i++) {
    const index = i32(manaIndices, i);
    const distance = u8(POOL_DISTANCE, index);
    const whiteTrip = chebyshev(white, index) + distance;
    const blackTrip = chebyshev(black, index) + distance;
    const mana = cellMana(u16(cells, index));
    if (mana === MANA_WHITE) {
      whiteOwn = Math.min(whiteOwn, whiteTrip);
      blackOther = Math.min(blackOther, blackTrip);
    } else if (mana === MANA_BLACK) {
      whiteOther = Math.min(whiteOther, whiteTrip);
      blackOwn = Math.min(blackOwn, blackTrip);
    } else {
      whiteOther = Math.min(whiteOther, whiteTrip);
      blackOther = Math.min(blackOther, blackTrip);
      continue;
    }
    const owner = mana - 1;
    lead += MANA_DEVELOPMENT[owner * BOARD_CELLS + index] ?? 0;
    if (distance <= 2) {
      const pool = u8(NEAREST_POOL, index);
      if (!manaMoveAllowed(p, pool) && cellMonColor(u16(cells, pool)) !== owner)
        lead += owner === 0 ? -2_800 : 2_800;
    }
  }
  lead += drainerValue(u16(cells, white), 0, whiteOwn, whiteOther);
  lead -= drainerValue(u16(cells, black), 1, blackOwn, blackOther);
  for (let id = 0; id < monLocations.length; id++) {
    const index = i32(monLocations, id);
    if (index >= 0) lead += MON_DEVELOPMENT[id * BOARD_CELLS + index] ?? 0;
  }
  return p.active === 0 || lead === 0 ? lead : -lead;
}

const ATTACK_TARGETS = [KIND_ANGEL, KIND_SPIRIT, KIND_DRAINER];

export function attackSetup(position: FastPosition): number {
  const { active, monLocations, cells, actionsUsed, potions } = position;
  const enemy = active ^ 1;
  const remaining = MONS_MOVES_PER_TURN - position.monsMoves;
  let best = 0;
  let guardSteps = Infinity;
  for (const kind of ATTACK_TARGETS) {
    const at = i32(monLocations, monId(kind, enemy));
    if (at < 0 || cellCooldown(u16(cells, at))) continue;
    const guarded = awakeAngelGuards(position, enemy, at);
    const loaded = kind === KIND_DRAINER && cellMana(u16(cells, at));
    const chain = guarded && loaded && i32(potions, active) > actionsUsed;
    let steps = estimatedAttackSteps(position, at, enemy, guarded, true);
    if (kind === KIND_ANGEL) guardSteps = steps;
    if (chain && guardSteps < steps) {
      const exposed = estimatedAttackSteps(position, at, enemy, false, true);
      steps = Math.min(steps, Math.max(exposed, guardSteps));
    }
    if (steps > remaining) continue;
    let priority = 3;
    if (kind === KIND_ANGEL) priority = angelCentrality(position, enemy);
    if (kind === KIND_DRAINER) priority = loaded ? 10 : 5;
    best = Math.max(best, priority * (MONS_MOVES_PER_TURN + 1 - steps));
  }
  return 160 * best + (actionsUsed ? 0 : 2_000);
}
