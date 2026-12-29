import type { Input } from "../engine/model/domain.js";
import type { MonsGame } from "../engine/game/mons-game.js";
import {
  FAST_WORKSPACE_ALLOCATION_FAILED,
  isFastWorkspaceAllocationFailure,
} from "./allocation.js";
import { moveToInputs, tryLoadPosition } from "./bridge.js";
import {
  DEFAULT_WEIGHTS,
  NORMAL_WEIGHTS,
  type EvalWeights,
} from "./evaluation-weights.js";
import { FastSearcher } from "./search.js";
import { DEFAULT_TUNING, type SearchTuning } from "./search-tuning.js";
import { FastPosition } from "./state.js";

export type AutomoveClock = () => number;
export type AutomovePreference = keyof typeof PACKED_SELECTION_PROFILES;
type SearcherRef = { deref(): FastSearcher | undefined };
type WeakRefGlobal = { WeakRef?: new (target: FastSearcher) => SearcherRef };

const shallowTuning = {
  ...DEFAULT_TUNING,
  lateMoveIndex: 2,
  lateMoveDeepIndex: 6,
  moveCountBase: 7,
  moveCountFactor: 7,
  aspirationDelta: 600,
  aspirationMinDepth: 2,
};

export const FAST_SEARCH_TUNING = Object.freeze({
  ...shallowTuning,
  planner: "fast",
  winsNextTurnThreat: 2_500,
  replyRetryPerPotion: 128,
}) satisfies SearchTuning;

export const NORMAL_SEARCH_TUNING = Object.freeze({
  ...shallowTuning,
  planner: "normal",
  cacheFutilityUpper: true,
}) satisfies SearchTuning;

export const PRO_SEARCH_TUNING = Object.freeze({
  ...DEFAULT_TUNING,
  planner: "pro",
  model: "learned-pro",
  retainVerifiedChallenger: true,
}) satisfies SearchTuning;

function profile(
  budgetMs: number,
  maxNodes: number,
  weights: EvalWeights,
  tuning: SearchTuning,
) {
  const limits = Object.freeze({ maxDepth: 40, maxNodes, tuning });
  return Object.freeze({ budgetMs, weights, limits });
}

export const PACKED_SELECTION_PROFILES = Object.freeze({
  fast: profile(50, 39_936, DEFAULT_WEIGHTS, FAST_SEARCH_TUNING),
  normal: profile(150, 184_000, NORMAL_WEIGHTS, NORMAL_SEARCH_TUNING),
  pro: profile(650, 2_000_000, DEFAULT_WEIGHTS, PRO_SEARCH_TUNING),
});

type PackedSelectionResult =
  | { readonly kind: "selected"; readonly inputs: Input[] }
  | { readonly kind: "fallback" };

function systemClock(): number {
  return globalThis.performance.now();
}

function readClock(clock: AutomoveClock): number {
  const now = clock();
  if (!Number.isFinite(now)) {
    throw new RangeError("automove clock must return a finite number");
  }
  return now;
}

class FastSearcherPool {
  #idle: SearcherRef | undefined;

  public run<Result>(
    operation: (searcher: FastSearcher) => Result,
  ): Result | typeof FAST_WORKSPACE_ALLOCATION_FAILED {
    const WeakRef = (globalThis as WeakRefGlobal).WeakRef;
    let searcher = WeakRef === undefined ? undefined : this.#idle?.deref();
    if (searcher === undefined) {
      try {
        searcher = new FastSearcher();
      } catch (error) {
        if (error instanceof RangeError) return FAST_WORKSPACE_ALLOCATION_FAILED;
        throw error;
      }
    }
    this.#idle = undefined;
    try {
      return operation(searcher);
    } catch (error) {
      if (isFastWorkspaceAllocationFailure(error)) {
        return FAST_WORKSPACE_ALLOCATION_FAILED;
      }
      throw error;
    } finally {
      if (WeakRef !== undefined) this.#idle ??= new WeakRef(searcher);
    }
  }
}

const SEARCHERS = new FastSearcherPool();

export function selectPackedInputs(
  game: MonsGame,
  preference: AutomovePreference,
  clock: AutomoveClock = systemClock,
): PackedSelectionResult {
  const profile = PACKED_SELECTION_PROFILES[preference];
  const endMs = readClock(clock) + profile.budgetMs;
  let timedOut = false;
  const deadlineReached = (): boolean => {
    if (timedOut) return true;
    timedOut = readClock(clock) >= endMs;
    return timedOut;
  };

  if (game.winnerColor() !== undefined || deadlineReached()) {
    return { kind: "fallback" };
  }

  let position: FastPosition;
  try {
    position = new FastPosition();
  } catch (error) {
    if (error instanceof RangeError) return { kind: "fallback" };
    throw error;
  }
  if (!tryLoadPosition(position, game, profile.limits.maxDepth) || deadlineReached()) {
    return { kind: "fallback" };
  }

  const outcome = SEARCHERS.run((searcher) => {
    if (deadlineReached()) return undefined;
    searcher.root.copyFrom(position);
    if (deadlineReached()) return undefined;
    return searcher.search(profile.limits, deadlineReached, profile.weights);
  });
  if (
    outcome === undefined ||
    isFastWorkspaceAllocationFailure(outcome) ||
    !outcome.supported ||
    outcome.move === 0
  ) {
    return { kind: "fallback" };
  }
  return { kind: "selected", inputs: moveToInputs(outcome.move) };
}
