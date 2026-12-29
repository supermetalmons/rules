import { BOARD_CELLS } from "../engine/board/geometry.js";
import {
  MANA_BLACK,
  MANA_SUPER,
  MANA_WHITE,
  OCC_MANA,
  OWN_POOL_DISTANCE,
  POOL_DISTANCE,
  cellMana,
  cellOccupancy,
  chebyshev,
  i32,
  manaScoreValue,
  u8,
  u16,
} from "./board.js";
import {
  DISTANCE_TABLE_SIZE,
  RACE_MAX_TURNS,
  UNREACHABLE_DISTANCE,
  type EvalTables,
} from "./evaluation-weights.js";
import type { FastPosition } from "./state.js";

const CACHE_SIZE = 256;

class ManaRoutes {
  nearest = UNREACHABLE_DISTANCE;
  onePointTrip = UNREACHABLE_DISTANCE;
  twoPointTrip = UNREACHABLE_DISTANCE;
  stepTurns = RACE_MAX_TURNS;
  adjacent = 0;
  assists = 0;

  reset(): void {
    this.nearest = this.onePointTrip = this.twoPointTrip = UNREACHABLE_DISTANCE;
    this.stepTurns = RACE_MAX_TURNS;
    this.adjacent = this.assists = 0;
  }

  include(own: boolean, walk: number, delivery: number, slot: number): void {
    this.nearest = Math.min(this.nearest, walk);
    if (own) {
      this.onePointTrip = Math.min(this.onePointTrip, walk + delivery);
      this.stepTurns = Math.min(this.stepTurns, delivery);
      if (delivery === 1) this.adjacent |= 1 << slot;
      if (delivery === 2) this.assists |= 1 << slot;
    } else {
      this.twoPointTrip = Math.min(this.twoPointTrip, walk + delivery);
    }
  }
}

class ManaSummary {
  revision = 0;
  drainers = 0;
  readonly white = new ManaRoutes();
  readonly black = new ManaRoutes();
  value = 0;
}

export class ManaCache {
  readonly #entries = Array.from({ length: CACHE_SIZE }, () => new ManaSummary());
  #revisions: object | undefined;
  #tables: EvalTables | undefined;

  public get(
    position: FastPosition,
    tables: EvalTables,
    drainerWhite: number,
    drainerBlack: number,
  ): ManaSummary {
    if (this.#revisions !== position.manaRevisions || this.#tables !== tables) {
      for (const entry of this.#entries) entry.revision = 0;
      this.#revisions = position.manaRevisions;
      this.#tables = tables;
    }
    const revision = position.manaRevision;
    const drainers = drainerWhite + drainerBlack * (BOARD_CELLS + 1);
    const slot =
      Math.imul(drainers ^ Math.imul(revision, 0x9e3779b1), 0x85ebca6b) >>> 24;
    const entry = this.#entries[slot];
    if (!entry) throw new RangeError("invalid mana cache slot");
    if (entry.revision !== revision || entry.drainers !== drainers) {
      summarizeMana(position, tables, drainerWhite, drainerBlack, entry);
      entry.revision = revision;
      entry.drainers = drainers;
    }
    return entry;
  }
}

export function summarizeMana(
  position: FastPosition,
  tables: EvalTables,
  drainerWhite: number,
  drainerBlack: number,
  summary = new ManaSummary(),
): ManaSummary {
  const { cells, manaIndices } = position;
  const { weights, manaPointsAttraction } = tables;
  const { white, black } = summary;
  white.reset();
  black.reset();
  let value = 0;
  for (let slot = 0; slot < position.manaCount; slot++) {
    const index = i32(manaIndices, slot);
    const cell = u16(cells, index);
    if (cellOccupancy(cell) !== OCC_MANA) continue;
    const mana = cellMana(cell);
    const delivery = u8(POOL_DISTANCE, index);
    const dw =
      drainerWhite >= 0 ? chebyshev(drainerWhite, index) : UNREACHABLE_DISTANCE;
    const db =
      drainerBlack >= 0 ? chebyshev(drainerBlack, index) : UNREACHABLE_DISTANCE;
    white.include(mana === MANA_WHITE, dw, delivery, slot);
    black.include(mana === MANA_BLACK, db, delivery, slot);
    if (weights.manaPointsAttraction !== 0) {
      if (drainerWhite >= 0)
        value += i32(
          manaPointsAttraction,
          manaScoreValue(mana, 0) * DISTANCE_TABLE_SIZE + dw,
        );
      if (drainerBlack >= 0)
        value -= i32(
          manaPointsAttraction,
          manaScoreValue(mana, 1) * DISTANCE_TABLE_SIZE + db,
        );
    }
    const control = Math.min(4, Math.max(-4, db - dw));
    if (mana === MANA_SUPER) {
      value += weights.supermanaDrainerControl * control;
    } else {
      const distance = u8(OWN_POOL_DISTANCE, (mana - 1) * BOARD_CELLS + index);
      const owner =
        i32(tables.manaToOwnerPool, distance) + i32(tables.manaToNearestPool, delivery);
      value +=
        (mana === MANA_WHITE ? owner : -owner) + weights.manaDrainerControl * control;
    }
  }
  summary.value = value;
  return summary;
}
