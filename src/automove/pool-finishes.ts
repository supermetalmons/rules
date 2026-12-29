import { MONS_MOVES_PER_TURN } from "../engine/board/config.js";
import { BOARD_SIZE } from "../engine/board/geometry.js";
import {
  CONS_BOMB,
  DEMON_TARGETS,
  KIND_DEMON,
  KIND_DRAINER,
  KIND_MYSTIC,
  KIND_SPIRIT,
  MYSTIC_TARGETS,
  POOL_DISTANCE,
  SPIRIT_TARGETS,
  cellConsumable,
  cellMana,
  cellMonKind,
  chebyshev,
  i32,
  manaScoreValue,
  midpoint,
  monId,
  u16,
  u8,
} from "./board.js";
import { spiritActions, spiritApproachTarget } from "./evaluation.js";
import * as moveOrder from "./moves.js";
import {
  MOD_BOMB,
  MOVE_BOMB,
  MOVE_DEMON,
  MOVE_MON,
  MOVE_SPIRIT,
  canUseAction,
  moveAux,
  moveFrom,
  moveModifier,
  moveTo,
  moveType,
  walkDistance,
  type FastPosition,
} from "./state.js";
import {
  analyzePoolRoutes,
  selectPoolTargets,
  pushApproach,
  pushSteps,
  type PoolPlan,
  type PoolRoutes,
} from "./pool-routes.js";

function attackSteps(p: FastPosition, move: number, target: number, guard: number) {
  const from = moveFrom(move);
  const to = moveTo(move);
  const cell = u16(p.cells, from);
  if (cellConsumable(cell) === CONS_BOMB) return Math.max(0, chebyshev(to, target) - 3);
  if (!canUseAction(p)) return Infinity;
  const kind = cellMonKind(cell);
  let targets = SPIRIT_TARGETS;
  if (kind === KIND_MYSTIC) targets = MYSTIC_TARGETS;
  else if (kind === KIND_DEMON) targets = DEMON_TARGETS;
  else if (kind !== KIND_SPIRIT) return Infinity;
  if (guard >= 0 && kind !== KIND_SPIRIT) target = guard;
  const start = i32(targets.starts, target);
  const end = start + i32(targets.counts, target);
  let best = Infinity;
  for (let i = start; i < end; i++) {
    const origin = i32(targets.list, i);
    if (p.cells[origin] !== 0 && origin !== from) continue;
    const between = midpoint(origin, target);
    if (kind === KIND_DEMON && between !== from && p.cells[between]) {
      const drainer = i32(p.monLocations, monId(KIND_DRAINER, p.active));
      if (origin !== to || between !== drainer) continue;
    }
    const distance = chebyshev(to, origin);
    if (distance < best && distance < MONS_MOVES_PER_TURN)
      best = walkDistance(p, to, origin, distance, from);
  }
  return best;
}

const via = (from: number, at: number, goal: number) =>
  chebyshev(from, at) + chebyshev(at, goal);

export function shouldKeepPool(position: FastPosition, pool: number): boolean {
  const { active, cells, monLocations } = position;
  const at = i32(monLocations, monId(KIND_DRAINER, active ^ 1));
  const distance = chebyshev(at, pool);
  const mana = cellMana(u16(cells, at));
  if (distance === 1 && mana === active + 1) return true;
  const spirit = i32(monLocations, monId(KIND_SPIRIT, active));
  const pushes = spiritActions(position, active, spirit);
  if (pushes < 2) return false;
  if (mana && distance > 1 && distance <= pushes) return true;
  if (i32(monLocations, monId(KIND_DRAINER, active)) !== pool) return false;
  return chebyshev(spiritApproachTarget(position, spirit), pool) === 2;
}

function drainerStepKey(
  routes: PoolRoutes,
  plan: PoolPlan,
  to: number,
  mana: number,
  openRoute: boolean | undefined,
): number {
  const {
    position,
    pool,
    need,
    steps,
    drainer,
    spirit,
    held,
    poolSteps,
    pushes,
    canDrop,
    stepFrom,
  } = routes;
  const { route, relayCarrier } = plan;
  const { active } = position;
  const distance = chebyshev(to, pool);
  const remaining = chebyshev(to, route);
  const checkWalk = held && remaining <= MONS_MOVES_PER_TURN;
  let key = 60_000 - remaining * 128 - distance * 16;
  const inReach = pushes && chebyshev(spirit, to) === 2;
  if (inReach) key += plan.boostPickup ? 20_000 : 10;
  const bypass = plan.tightWalk && inReach && !openRoute && remaining === steps;
  if (bypass && walkDistance(position, to, pool, steps, drainer) === steps)
    key += 30_000;
  if (plan.deliverFirst && distance < poolSteps) key += 100_000;
  else if (remaining >= plan.routeDistance) key -= 20_000;
  else if (plan.advance || (plan.takeFirst && to === route)) key += 70_000;
  else if (checkWalk) {
    const walk = walkDistance(position, to, route, remaining, drainer);
    if (walk > remaining) key -= 25;
  }
  if (!held && inReach && mana && route === stepFrom && to !== route) key++;
  if (relayCarrier) key -= pushApproach(spirit, to) * 12;
  if (canDrop && mana && poolSteps === 1 && distance > 1)
    key = distance < steps ? moveOrder.SCORE_KEY + (1 << 19) : 125_000;
  else if (canDrop && !mana && need > 2 && poolSteps === 2 && distance === 1)
    key = 95_000 - remaining;
  else if (held && mana) {
    const swap = !canDrop && mana === active + 1;
    const canRelay = distance < steps + pushes && relayCarrier;
    const equal = manaScoreValue(mana, active) === routes.heldPoints;
    if (plan.swapToScore) key += 95_000;
    if (swap && plan.doubleSwap && distance === 2)
      key = moveOrder.SCORE_KEY + (1 << 20);
    else if (swap && canRelay && (routes.stepSources > 1 || to !== stepFrom))
      key += 80_000;
    else if (canDrop && mana !== held) key += 10_000;
    else if (canDrop || to !== route || !equal) key -= 30_000;
  }
  return key;
}

function spiritStepKey(
  routes: PoolRoutes,
  plan: PoolPlan,
  to: number,
): number | undefined {
  const { pool, steps, drainer } = routes;
  const { route } = plan;
  const reach = chebyshev(to, plan.aim);
  if (
    route < 0 &&
    routes.strongTargets < 2 &&
    plan.approach >= steps &&
    reach > steps + 1
  )
    return undefined;
  const distance = chebyshev(to, pool);
  let key = plan.spiritPriority - Math.abs(reach - 2) * 128 - distance * 32;
  if (plan.doublePass && chebyshev(to, drainer) === 2 && chebyshev(to, route) === 2)
    key += 200_000;
  if (plan.fullReach && reach === 2) key += Math.min(distance, 3 + plan.manaStep) * 64;
  if (plan.blockedPool || (route < 0 && plan.multiPush)) {
    const row = Math.trunc(to / BOARD_SIZE) - Math.trunc(pool / BOARD_SIZE);
    key -= Math.abs(row) + Math.abs((to % BOARD_SIZE) - (pool % BOARD_SIZE));
  }
  return key;
}

function monStepKey(
  routes: PoolRoutes,
  plan: PoolPlan,
  move: number,
  mana: number,
  openRoute: boolean | undefined,
): number | undefined {
  const {
    position,
    pool,
    need,
    steps,
    drainer,
    spirit,
    potion,
    held,
    poolSteps,
    pushes,
  } = routes;
  const { route, routeDistance, pushTarget, guard, blockedPool, collect } = plan;
  const from = moveFrom(move);
  const to = moveTo(move);
  let key: number;
  if (collect) {
    const origin = from === spirit ? potion : spirit;
    const toPotion = chebyshev(from, potion);
    if (
      chebyshev(to, potion) < toPotion &&
      pushSteps(origin, pushTarget, pool, plan.manaStep) <= steps - toPotion &&
      (moveModifier(move) !== MOD_BOMB || (plan.bombThenPush && from === spirit))
    ) {
      const restoresAction = pushes === 1 && from === spirit && to === potion;
      const priority = plan.needsDelivery && !restoresAction ? 18_000 : 180_000;
      return priority - chebyshev(to, potion) * 2 + Number(from === spirit);
    }
  }
  if (from === pool) {
    key = blockedPool ? 1 : 100_000;
    if (blockedPool && !plan.sparePush && !routes.closeFinish)
      key = 100_000 + chebyshev(to, spirit);
    if (held && need > 2 && chebyshev(drainer, to) >= poolSteps) key += 256;
    if (from === drainer && route >= 0) {
      const pickup = need > 1 && routes.carrier >= 0 ? 90_000 : 25_000;
      key = pickup - chebyshev(route, to) * 256;
    }
    return key;
  }
  if (from === drainer && route >= 0) {
    return drainerStepKey(routes, plan, to, mana, openRoute);
  }
  const leavesEntrance = chebyshev(from, pool) === 1 && chebyshev(to, pool) > 1;
  const path = route < 0 ? Infinity : via(drainer, from, route);
  const onRoute = route >= 0 && path === routeDistance;
  const detour = plan.canDetour && path === poolSteps + 1;
  if (plan.moveAside && leavesEntrance) {
    key = 90_000;
  } else if (plan.clearShot && from === plan.firingSquare && from !== plan.mystic) {
    key = 85_000;
  } else if (plan.canClear && (onRoute || detour) && via(drainer, to, route) > path) {
    key = 100_000;
  } else if (plan.needsAttack && !(from === spirit && plan.helpFirst)) {
    const walk = attackSteps(position, move, plan.target, guard);
    if (walk >= plan.attackLimit) return undefined;
    const kind = cellMonKind(u16(position.cells, from));
    key = 70_000 - walk * 128;
    if (kind === KIND_MYSTIC) key += 192;
    if (kind === KIND_SPIRIT) key += guard >= 0 ? 1_050 : 32;
    if (plan.multiPush && from === spirit && chebyshev(to, pushTarget) === 2) key += 64;
  } else if (from === spirit && pushes) {
    return spiritStepKey(routes, plan, to);
  } else if (
    plan.canPush &&
    chebyshev(spirit, from) + pushApproach(from, pushTarget) < steps
  ) {
    key = 1;
  } else if (
    (from === routes.stepPool && plan.routePoints === 1 && plan.tripCost < steps) ||
    (routes.adjacentStep && chebyshev(from, pool) === 2) ||
    leavesEntrance ||
    (onRoute && via(drainer, to, route) > routeDistance)
  ) {
    key = 40_000;
  } else return undefined;
  return key;
}

function spiritPushKey(
  routes: PoolRoutes,
  plan: PoolPlan,
  move: number,
  mana: number,
  openRoute: boolean | undefined,
  opponent: boolean,
): number | undefined {
  const { position, pool, need, steps, drainer, held, ready } = routes;
  const {
    route,
    tripCost,
    pushTarget,
    pushDistance,
    needsAttack,
    multiPush,
    sparePush,
  } = plan;
  const { active, cells } = position;
  const from = moveFrom(move);
  const to = moveTo(move);
  let key: number;
  const dest = moveAux(move);
  const next = pushApproach(from, dest);
  const distance = chebyshev(dest, pool);
  const progress = chebyshev(to, pool) - distance;
  const walk = ready && mana ? chebyshev(dest, drainer) : Infinity;
  const trip = walk + distance;
  const reroute = to === route && trip === tripCost && !openRoute;
  const advances = progress > 0 || walk < chebyshev(to, drainer) || reroute;
  const gain =
    to === drainer && route >= 0 ? plan.routeDistance - chebyshev(dest, route) : -1;
  const swap = cellMana(u16(cells, dest));
  const drop = mana === active + 1 ? need === 2 && swap === mana : swap && plan.canTake;
  const help = plan.assist && mana === active + 1 && u8(POOL_DISTANCE, to) === 2;
  if (plan.freeExit && distance > 1 && chebyshev(to, pool) === 1 && opponent) {
    key = 90_000;
  } else if (plan.dislodge && to === routes.enemy && mana && drop) {
    key = 180_000 - distance * 32 - next;
  } else if (plan.reserve && mana === active + 1) {
    key = 100;
  } else if (gain > 0 || (gain === 0 && tripCost >= steps)) {
    key = (needsAttack || plan.saveAction ? 8_000 : 100_000) - distance * 32 - next;
  } else if (help && u8(POOL_DISTANCE, dest) === 1) {
    key = needsAttack || plan.collect ? 210_000 : 115_000;
    const canSwap = held && need > 2 && route >= 0;
    if (canSwap && via(route, dest, pool) === chebyshev(route, pool)) key -= 1_000;
  } else if (to === pushTarget && progress >= (sparePush ? 0 : 1)) {
    const clearFirst = needsAttack && !(sparePush && pushDistance === 1);
    key = (clearFirst ? 9_000 : 120_000) - next;
    if (ready && need > routes.pushPoints) key -= walk * 32;
  } else if (ready && mana && advances) {
    const relay =
      (to === route || to === routes.exchange) &&
      next === 0 &&
      trip + 2 <= routes.maxTrip;
    let priority = trip <= steps || relay ? 110_000 : 20_000;
    const save = held && multiPush && to !== pushTarget;
    if (save || (plan.relayCarrier && trip > steps)) priority = 8_000;
    key = (needsAttack ? 7_000 : priority) - distance * 32 - next;
  } else if (multiPush) {
    const before = chebyshev(pushTarget, to);
    if (before >= chebyshev(pushTarget, from)) return undefined;
    if (before > chebyshev(pushTarget, dest)) return undefined;
    const clears =
      route < 0 && !routes.poolCell && pushDistance < routes.readyPushes && opponent;
    key = (clears ? 85_000 : 15_000) + distance;
  } else return undefined;
  return key;
}

export function generatePoolFinishes(
  position: FastPosition,
  moves: Int32Array,
  keys: Int32Array,
  pool: number,
): number {
  const routes = analyzePoolRoutes(position, pool);
  if (!routes) return 0;
  const plan = selectPoolTargets(routes);
  if (plan === "all-pools") return moveOrder.generateFinishes(position, moves, keys);
  const { steps, drainer, held } = routes;
  const { route, routeDistance } = plan;
  const { active, cells } = position;
  let openRoute: boolean | undefined;
  const count = moveOrder.generateMoves(position, moves, keys, "pool");
  let write = 0;
  for (let i = 0; i < count; i++) {
    const move = i32(moves, i);
    const type = moveType(move);
    const from = moveFrom(move);
    const to = moveTo(move);
    let key = i32(keys, i);
    if (held && type === MOVE_MON && from === drainer && to === pool) {
      if (routes.exchange >= 0) key = 1;
      else if (
        plan.multiPush &&
        (routes.need >= 4 || (routes.canDrop && steps > 1 && plan.pushDistance === 2))
      )
        key += 1 << 12;
    } else if (key < moveOrder.SCORE_KEY) {
      const targetCell = u16(cells, to);
      const mana = cellMana(targetCell);
      if (type === MOVE_MON) {
        if (plan.tightWalk && from === drainer)
          openRoute ??=
            walkDistance(position, drainer, route, routeDistance) === routeDistance;
        const step = monStepKey(routes, plan, move, mana, openRoute);
        if (step === undefined) continue;
        key = step;
      } else if (
        (type === MOVE_BOMB && from === routes.spirit && plan.pushTarget >= 0) ||
        (type === MOVE_DEMON &&
          (from === pool ||
            (route >= 0 && via(drainer, from, route) === routeDistance))) ||
        (type !== MOVE_SPIRIT && plan.canClear && via(drainer, to, pool) <= steps) ||
        to === pool ||
        to === plan.target ||
        (to === plan.guard && (type !== MOVE_SPIRIT || routes.pushes > 1))
      ) {
        key = 200_000;
      } else {
        const opponent = moveOrder.isEnemyAwakeMon(targetCell, active);
        const inWay = type === MOVE_SPIRIT && plan.canShift && mana && mana !== held;
        const blocker =
          !plan.needsAttack &&
          route >= 0 &&
          (opponent || inWay) &&
          via(drainer, to, route) === routeDistance;
        if (blocker || (type === MOVE_SPIRIT && to === route))
          openRoute ??=
            walkDistance(position, drainer, route, routeDistance) === routeDistance;
        if (blocker) {
          const clears =
            !openRoute &&
            walkDistance(position, drainer, route, routeDistance, to) === routeDistance;
          key = mana || clears ? 200_000 : 12_000;
        } else if (type === MOVE_SPIRIT) {
          const push = spiritPushKey(routes, plan, move, mana, openRoute, opponent);
          if (push === undefined) continue;
          key = push;
        } else continue;
      }
    }
    keys[write] = key;
    moves[write++] = move;
  }
  return write;
}
