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
  manaScoreValue,
} from "./board.js";
import {
  DISTANCE_TABLE_SIZE,
  RACE_MAX_TURNS,
  UNREACHABLE_DISTANCE,
  type EvalTables,
} from "./evaluation-weights.js";
import type { FastPosition } from "./state.js";

const CACHE_SIZE = 256;

class ManaSummary {
  revision = 0;
  drainers = 0;
  nearestManaWhite = 0;
  nearestManaBlack = 0;
  onePointPickupWhite = 0;
  onePointPickupBlack = 0;
  twoPointPickupWhite = 0;
  twoPointPickupBlack = 0;
  manaStepTurnsWhite = 0;
  manaStepTurnsBlack = 0;
  adjacentWhite = 0;
  adjacentBlack = 0;
  assistsWhite = 0;
  assistsBlack = 0;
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
  const weights = tables.weights;
  const drainerReadyWhite = drainerWhite >= 0;
  const drainerReadyBlack = drainerBlack >= 0;
  let nearestManaWhite = UNREACHABLE_DISTANCE;
  let nearestManaBlack = UNREACHABLE_DISTANCE;
  let onePointPickupWhite = UNREACHABLE_DISTANCE;
  let onePointPickupBlack = UNREACHABLE_DISTANCE;
  let twoPointPickupWhite = UNREACHABLE_DISTANCE;
  let twoPointPickupBlack = UNREACHABLE_DISTANCE;
  let manaStepTurnsWhite = RACE_MAX_TURNS;
  let manaStepTurnsBlack = RACE_MAX_TURNS;
  let adjacentWhite = 0;
  let adjacentBlack = 0;
  let assistsWhite = 0;
  let assistsBlack = 0;
  let value = 0;
  for (let slot = 0; slot < position.manaCount; slot += 1) {
    const index = manaIndices[slot] ?? 0;
    const cell = cells[index] ?? 0;
    if (cellOccupancy(cell) !== OCC_MANA) continue;
    const mana = cellMana(cell);
    const distanceWhite = drainerReadyWhite
      ? chebyshev(drainerWhite, index)
      : UNREACHABLE_DISTANCE;
    const distanceBlack = drainerReadyBlack
      ? chebyshev(drainerBlack, index)
      : UNREACHABLE_DISTANCE;
    if (distanceWhite < nearestManaWhite) nearestManaWhite = distanceWhite;
    if (distanceBlack < nearestManaBlack) nearestManaBlack = distanceBlack;
    const scoreDistance = POOL_DISTANCE[index] ?? 0;
    if (drainerReadyWhite) {
      const pickupScoreDistance = distanceWhite + scoreDistance;
      if (mana === MANA_WHITE && pickupScoreDistance < onePointPickupWhite) {
        onePointPickupWhite = pickupScoreDistance;
      } else if (mana !== MANA_WHITE && pickupScoreDistance < twoPointPickupWhite) {
        twoPointPickupWhite = pickupScoreDistance;
      }
    }
    if (drainerReadyBlack) {
      const pickupScoreDistance = distanceBlack + scoreDistance;
      if (mana === MANA_BLACK && pickupScoreDistance < onePointPickupBlack) {
        onePointPickupBlack = pickupScoreDistance;
      } else if (mana !== MANA_BLACK && pickupScoreDistance < twoPointPickupBlack) {
        twoPointPickupBlack = pickupScoreDistance;
      }
    }
    let control = distanceBlack - distanceWhite;
    if (control > 4) control = 4;
    if (control < -4) control = -4;
    if (weights.manaPointsAttraction !== 0) {
      const attraction = tables.manaPointsAttraction;
      if (drainerReadyWhite) {
        value +=
          attraction[manaScoreValue(mana, 0) * DISTANCE_TABLE_SIZE + distanceWhite] ??
          0;
      }
      if (drainerReadyBlack) {
        value -=
          attraction[manaScoreValue(mana, 1) * DISTANCE_TABLE_SIZE + distanceBlack] ??
          0;
      }
    }
    if (mana === MANA_SUPER) {
      value += weights.supermanaDrainerControl * control;
    } else {
      const ownerColor = mana - 1;
      const ownerSign = ownerColor === 0 ? 1 : -1;
      if (scoreDistance === 1) {
        if (ownerColor === 0) adjacentWhite |= 1 << slot;
        else adjacentBlack |= 1 << slot;
      }
      if (scoreDistance === 2) {
        if (ownerColor === 0) assistsWhite |= 1 << slot;
        else assistsBlack |= 1 << slot;
      }
      value +=
        ownerSign *
        (tables.manaToOwnerPool[
          OWN_POOL_DISTANCE[ownerColor * BOARD_CELLS + index] ?? 0
        ] ?? 0);
      value += ownerSign * (tables.manaToNearestPool[scoreDistance] ?? 0);
      value += weights.manaDrainerControl * control;
      if (ownerColor === 0) {
        if (scoreDistance < manaStepTurnsWhite) manaStepTurnsWhite = scoreDistance;
      } else if (scoreDistance < manaStepTurnsBlack) {
        manaStepTurnsBlack = scoreDistance;
      }
    }
  }

  summary.nearestManaWhite = nearestManaWhite;
  summary.nearestManaBlack = nearestManaBlack;
  summary.onePointPickupWhite = onePointPickupWhite;
  summary.onePointPickupBlack = onePointPickupBlack;
  summary.twoPointPickupWhite = twoPointPickupWhite;
  summary.twoPointPickupBlack = twoPointPickupBlack;
  summary.manaStepTurnsWhite = manaStepTurnsWhite;
  summary.manaStepTurnsBlack = manaStepTurnsBlack;
  summary.adjacentWhite = adjacentWhite;
  summary.adjacentBlack = adjacentBlack;
  summary.assistsWhite = assistsWhite;
  summary.assistsBlack = assistsBlack;
  summary.value = value;
  return summary;
}
