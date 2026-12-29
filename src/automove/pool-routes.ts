import { MONS_MOVES_PER_TURN, TARGET_SCORE } from "../engine/board/config.js";
import { canMoveManaForCounts } from "../engine/rules/legality.js";
import {
  COLOR_COUNT,
  CONS_BOMB,
  KIND_ANGEL,
  KIND_DRAINER,
  KIND_MYSTIC,
  KIND_SPIRIT,
  MANA_SUPER,
  MYSTIC_TARGETS,
  NEAREST_POOL,
  OCC_MANA,
  OCC_MON,
  POOL_DISTANCE,
  SQ_MON_BASE,
  cellConsumable,
  cellCooldown,
  cellMana,
  cellMonColor,
  cellOccupancy,
  chebyshev,
  i32,
  manaScoreValue,
  midpoint,
  monId,
  u16,
  u8,
} from "./board.js";
import { spiritActions } from "./evaluation.js";
import { isEnemyAwakeMon } from "./moves.js";
import {
  awakeAngelGuards,
  canUseAction,
  manaMoveAllowed,
  reachablePotion,
  walkDistance,
  type FastPosition,
} from "./state.js";

export const pushApproach = (from: number, target: number) =>
  Math.abs(chebyshev(from, target) - 2);

export function pushSteps(
  from: number,
  target: number,
  pool: number,
  manaStep: number,
) {
  // The Spirit must reach the first push and get within range of the last one.
  return Math.max(pushApproach(from, target), chebyshev(from, pool) - 3 - manaStep);
}

function routeBlocker(position: FastPosition, from: number, goal: number) {
  const { cells, monLocations, active } = position;
  const trip = chebyshev(from, goal);
  if (walkDistance(position, from, goal, trip) === trip) return -1;
  let target = -1;
  let nearest = Infinity;
  for (let id = active ^ 1; id < monLocations.length; id += COLOR_COUNT) {
    const at = i32(monLocations, id);
    if (at < 0 || !isEnemyAwakeMon(u16(cells, at), active)) continue;
    const distance = chebyshev(at, goal);
    if (distance >= nearest || chebyshev(from, at) + distance !== trip) continue;
    target = at;
    nearest = distance;
  }
  return target;
}

function hasManaInRange(
  position: FastPosition,
  enemy: number,
  pool: number,
  range: number,
): boolean {
  if (
    enemy >= 0 &&
    cellMana(u16(position.cells, enemy)) &&
    chebyshev(enemy, pool) <= range
  )
    return true;
  for (let i = 0; i < position.manaCount; i++) {
    if (chebyshev(i32(position.manaIndices, i), pool) <= range) return true;
  }
  return false;
}

export function analyzePoolRoutes(position: FastPosition, pool: number) {
  const { active, cells, monLocations, manaCount, manaIndices } = position;
  const need = TARGET_SCORE - (active ? position.blackScore : position.whiteScore);
  const steps = MONS_MOVES_PER_TURN - position.monsMoves;
  const spirit = i32(monLocations, monId(KIND_SPIRIT, active));
  const drainer = i32(monLocations, monId(KIND_DRAINER, active));
  const potion = steps > 0 && spirit >= 0 ? reachablePotion(position, steps) : -1;
  const action = canUseAction(position);
  const readyPushes = spiritActions(position, active, spirit);
  const pushes =
    (potion < 0 ? readyPushes : spiritActions(position, active, spirit, 1)) ||
    Number(action && cellConsumable(u16(cells, spirit)) === CONS_BOMB);
  const poolSteps = drainer < 0 ? Infinity : chebyshev(drainer, pool);
  const canDeliver = poolSteps <= steps + pushes;
  const canStep = canMoveManaForCounts(position.firstTurn, position.manaMoves);
  const enemy = i32(monLocations, monId(KIND_DRAINER, active ^ 1));
  // Without a Drainer route, even a direct push needs a nearby mana source.
  const maxRange = Math.max(1, pushes + Number(canStep));
  if (!canDeliver && !hasManaInRange(position, enemy, pool, maxRange)) return undefined;

  const poolCell = u16(cells, pool);
  const occupied = isEnemyAwakeMon(poolCell, active);
  const acceptsMana = manaMoveAllowed(position, pool);
  const maxTrip = steps + 2 * pushes;
  const cell = u16(cells, drainer);
  const held = cellMana(cell);
  const twoPointRelay =
    pushes > 1 && (need === 2 ? !held || held === active + 1 : !held && need === 3);
  const heldPoints = held && manaScoreValue(held, active);
  const stepAfterSwap = canStep && held === active + 1;
  const canDrop = stepAfterSwap && need > 1;
  const canExchange = canDrop && poolSteps === 1 && pushes;
  const canReturn = held && !canDrop && poolSteps + 2 <= steps;
  const ready = drainer >= 0 && (held !== 0 || cellCooldown(cell) === 0);
  let route = held && canDeliver ? pool : -1;
  let tripCost = route < 0 ? Infinity : poolSteps;
  let firstTrip = held ? u8(POOL_DISTANCE, drainer) : Infinity;
  let available = firstTrip <= steps + pushes ? heldPoints : 0;
  let routePoints = Math.min(need, available);
  const center = midpoint(drainer, pool);
  let extraDistance = canDrop ? 0 : Infinity;
  let pushTarget = -1;
  let strongTargets = 0;
  let stepPool = -1;
  let adjacentStep = false;
  let stepSources = 0;
  let stepFrom = -1;
  let exchange = -1;
  let carrier = -1;
  let pushPoints = 0;
  let closeFinish = false;
  for (let i = 0; i <= manaCount; i++) {
    const loose = i < manaCount;
    const index = loose ? i32(manaIndices, i) : enemy;
    const mana = cellMana(u16(cells, index));
    if (mana === 0) continue;
    const distance = chebyshev(index, pool);
    const nearest = u8(POOL_DISTANCE, index);
    const own = mana === active + 1;
    const points = manaScoreValue(mana, active);
    if (points >= need && distance < pushes) closeFinish = true;
    let walk = ready ? chebyshev(index, drainer) : Infinity;
    const reach = chebyshev(spirit, index);
    const approach = Math.abs(reach - 2);
    if (!loose) {
      // A Spirit exchange or attack can leave the carried mana on the pickup square.
      const preferPush =
        distance <= pushes && (own || pushSteps(spirit, index, pool, 0) <= steps);
      const guarded =
        routePoints >= need && awakeAngelGuards(position, active ^ 1, index);
      const spare = steps - walk - distance;
      let movable = mana !== MANA_SUPER;
      if (!movable && pushes && need === 2 && distance === 2 && approach <= spare)
        for (let j = 0; j < manaCount; j++)
          if (chebyshev(index, i32(manaIndices, j)) === 1) movable = true;
      const canReach = action && spare >= 0 && movable;
      const extraPoint = Number(extraDistance === 0 && poolSteps < steps);
      const keepLoad = route === pool && heldPoints === 2 && need <= 2 + extraPoint;
      const release = canReach && !preferPush && !guarded && !keepLoad;
      const assist = need === 1 && potion >= 0 && distance === 2;
      if (release || (own && (distance === 1 || assist))) carrier = index;
      if (!release) walk = Infinity;
    }
    const trip = walk + distance;
    const step = Number(own && loose && canStep);
    if (step && need === 2 && nearest === 1) {
      const destination = u8(NEAREST_POOL, index);
      if (distance === 1) adjacentStep = true;
      else stepPool = destination;
      if (manaMoveAllowed(position, destination)) {
        stepSources++;
        stepFrom = index;
      }
    }
    const canPass = canExchange && loose && walk >= 2 && walk <= pushes + 1;
    if (canPass && distance === walk + 1 && approach + 3 <= steps) exchange = index;
    const range = pushes && reach <= steps + 2 ? pushes + step : Number(own);
    if (walk + nearest <= maxTrip || nearest <= range) available += points;
    firstTrip = Math.min(firstTrip, walk + nearest);
    extraDistance = Math.min(extraDistance, nearest - step);
    const reserveStep = canReturn || (step && acceptsMana);
    const reserved = loose && need > 2 && distance === 1 && reserveStep;
    // Saving two steps per push requires reaching the loose mana before pickup.
    const setup = trip > steps + pushes ? approach : 0;
    if (canDeliver && !reserved && trip + setup <= maxTrip) {
      const value = Math.min(need, points);
      const pointGap = routePoints - value;
      const cost = trip * routePoints - tripCost * value;
      const relativeCost = twoPointRelay && pointGap ? pointGap : cost;
      const exchangeFirst = !held && step && need > 1 && poolSteps === 1;
      const offset = chebyshev(index, center) - chebyshev(route, center);
      const secondTrip = !held && need > 2 && trip + 2 <= steps;
      const preference =
        pointGap ||
        Number(canDrop && step && route === pool && pushes > 1 && distance === 2) ||
        (secondTrip ? chebyshev(route, pool) - distance : 0) ||
        (exchangeFirst ? -offset : offset) ||
        walk - chebyshev(drainer, route);
      const releaseFirst = !loose && stepPool >= 0 && tripCost > steps;
      if (releaseFirst || relativeCost < 0 || (relativeCost === 0 && preference < 0)) {
        route = index;
        routePoints = value;
        tripCost = trip;
      }
    }
    if (distance > range) continue;
    const canCarryInstead =
      need === 1 && route === index && trip <= steps && distance === 2 && pushes === 1;
    if (canCarryInstead && walkDistance(position, index, pool, 2, spirit) > 2) continue;
    if (points === 2 || need === 1) strongTargets++;
    const preferNear = points === 2 && (poolCell !== 0 || !loose);
    const nearer = preferNear && distance < chebyshev(pushTarget, pool);
    const pairSteps = step && pushes > 1 && route < 0 && distance === 2 && stepSources;
    const quicker = nearer || (reach === 2 && chebyshev(spirit, pushTarget) !== 2);
    if (points > pushPoints || (points === pushPoints && (quicker || pairSteps))) {
      pushTarget = index;
      pushPoints = points;
    }
  }
  if ((route < 0 && pushTarget < 0) || available < need) return undefined;
  if (twoPointRelay && routePoints === 2 && tripCost > steps && pushPoints < 2) {
    pushTarget = -1;
    pushPoints = 0;
  }
  // A swap can leave the carried mana one regular step from scoring.
  // Otherwise each extra Drainer delivery needs a trip out from a pool and back.
  const scores = Math.ceil(need / 2);
  const needsDrainer = scores > 1 && extraDistance * scores > pushes;
  if (needsDrainer && firstTrip + 2 * extraDistance * (scores - 1) > maxTrip)
    return undefined;
  return {
    position,
    pool,
    need,
    steps,
    drainer,
    spirit,
    enemy,
    potion,
    held,
    heldPoints,
    ready,
    poolSteps,
    poolCell,
    occupied,
    acceptsMana,
    action,
    readyPushes,
    pushes,
    maxTrip,
    canStep,
    canDrop,
    stepAfterSwap,
    route,
    routePoints,
    tripCost,
    firstTrip,
    extraDistance,
    pushTarget,
    pushPoints,
    strongTargets,
    stepPool,
    adjacentStep,
    stepSources,
    stepFrom,
    exchange,
    carrier,
    closeFinish,
  } as const;
}

export type PoolRoutes = NonNullable<ReturnType<typeof analyzePoolRoutes>>;

export function selectPoolTargets(routes: PoolRoutes) {
  let { route, tripCost, routePoints, pushTarget } = routes;
  const {
    position,
    pool,
    need,
    steps,
    drainer,
    spirit,
    enemy,
    held,
    ready,
    poolSteps,
    poolCell,
    occupied,
    acceptsMana,
    action,
    readyPushes,
    pushes,
    canDrop,
    stepAfterSwap,
    firstTrip,
    extraDistance,
    pushPoints,
    adjacentStep,
    exchange,
    carrier,
  } = routes;
  const { active, cells, monLocations } = position;
  const cell = u16(cells, drainer);
  const bombThenPush = occupied && action;
  const oneShort = canDrop && need === 2;
  const swapToScore = stepAfterSwap && poolSteps <= 2 && occupied && acceptsMana;
  const doubleSwap = !occupied && poolSteps === 1 && steps >= 4 && need > 2;
  const needsBoth = routePoints < need && pushPoints < need;
  if (adjacentStep && pushes && carrier >= 0 && needsBoth) {
    if (chebyshev(carrier, pool) === 1 && pushApproach(spirit, carrier) <= steps) {
      route = -1;
      pushTarget = carrier;
    }
  }
  const pushWins = pushPoints >= need;
  const pushDistance = pushTarget < 0 ? Infinity : chebyshev(pushTarget, pool);
  const open = pushTarget >= 0 && acceptsMana;
  const lastStep = held && need === 1 && poolSteps === steps;
  const direct = lastStep && !poolCell && pushTarget < 0;
  if (direct || (adjacentStep && canDrop && poolSteps <= steps && occupied)) {
    route = pool;
    tripCost = poolSteps;
    routePoints = 1;
  }
  const enough = routePoints === need;
  const deliveryWins = route === pool && enough;
  const canClear = (drainer === pool || route === pool) && enough && tripCost < steps;
  let target = held && deliveryWins ? -1 : carrier;
  if (!open && occupied) target = pool;
  if (target < 0 && canClear) target = routeBlocker(position, drainer, route);
  const stepReady = open && pushPoints === 1 && pushDistance === 1;
  if (need > 1 && route < 0 && stepReady && carrier !== pushTarget)
    return "all-pools" as const;
  if (drainer === pool && adjacentStep && pushDistance === 2)
    target = routeBlocker(position, drainer, pushTarget);
  const needsAttack = target >= 0;
  const ally = cellOccupancy(poolCell) === OCC_MON && cellMonColor(poolCell) === active;
  const clearPoolExit = pushes > 0 && pushDistance === 1 && ally;
  const shielded = needsAttack && awakeAngelGuards(position, active ^ 1, target);
  const guard = shielded ? i32(monLocations, monId(KIND_ANGEL, active ^ 1)) : -1;
  const needsDelivery = route >= 0 && !pushWins;
  const attackLimit = needsDelivery ? steps - tripCost : steps;
  const mystic = i32(monLocations, monId(KIND_MYSTIC, active));
  const firingSquare = i32(MYSTIC_TARGETS.list, i32(MYSTIC_TARGETS.starts, pool));
  const awake = mystic >= 0 && !cellCooldown(u16(cells, mystic));
  const canShoot = target === pool && guard < 0 && action && awake;
  const mysticSteps = canShoot
    ? walkDistance(position, mystic, firingSquare, attackLimit - 1)
    : Infinity;
  const clearShot = mysticSteps < attackLimit;
  const assist = need > 1 && pushPoints < need && (!needsAttack || pushes > 1);
  const canPush = pushes > 0 && pushTarget >= 0;
  const multiPush = canPush && pushes > 1;
  const blockedPool = multiPush && poolCell && chebyshev(spirit, pool) === steps + 2;
  const sparePush = blockedPool && pushDistance < pushes;
  const boostPickup = !needsAttack && (!held || (canDrop && route !== pool));
  const latePickup = !held && firstTrip > steps && tripCost >= steps + pushes;
  const needsBoost = route === pool ? tripCost > steps : latePickup;
  const reserve = multiPush && needsDelivery && enough && needsBoost;
  let aim = pushTarget >= 0 ? pushTarget : route === pool ? drainer : route;
  if (exchange >= 0) aim = exchange;
  const approach = pushApproach(spirit, aim);
  const spareWalk = poolSteps + (multiPush && !stepReady ? approach : 0) <= steps;
  const shortfall = held && route === pool && routes.heldPoints < need;
  const saveAction = shortfall && (!canDrop || pushTarget < 0) && spareWalk;
  const canHelpPickup =
    !held && pushTarget < 0 && approach + tripCost <= routes.maxTrip;
  const canBoost = tripCost === steps + 1 || (!held && chebyshev(spirit, route) <= 3);
  const secondPoint = oneShort && pushPoints === 1;
  const fits = tripCost + approach <= steps;
  const splitPickup =
    route === pushTarget ? pushPoints === 1 && fits : extraDistance > 0 && !fits;
  const helpDrop = secondPoint && approach + poolSteps <= steps + pushes;
  const boost = canHelpPickup || helpDrop || (multiPush && stepReady && canBoost);
  const assistNow = tripCost > steps ? boost : !held && multiPush && splitPickup;
  const onBase = u8(position.squares, spirit) >= SQ_MON_BASE;
  const urgent =
    (!held && routes.stepPool >= 0 && !stepReady && route < 0 && multiPush) ||
    (secondPoint && onBase && route === pushTarget && pushDistance === 2) ||
    (multiPush && oneShort && !stepReady && approach + poolSteps > steps) ||
    (multiPush && deliveryWins && tripCost === steps) ||
    (held && need >= 4 && stepReady && (multiPush || poolSteps <= 2)) ||
    exchange >= 0 ||
    pushWins ||
    (needsDelivery && assistNow) ||
    (pushPoints === 2 &&
      ((!held && extraDistance === 0) || approach + firstTrip <= steps));
  const pushSeries =
    need >= 4 && pushPoints === 2 && multiPush && approach > 0 && poolSteps > steps;
  const spiritPriority = pushSeries ? 125_000 : urgent ? 75_000 : 30_000;
  const readyPass = !approach && route === pushTarget && tripCost <= steps + pushes;
  const earlyPickup = (need > 2 && tripCost <= steps) || readyPass;
  const prioritizePickup = multiPush && !held && routePoints === 2 && earlyPickup;
  const manaStep = Number(routes.canStep && pushPoints === 1 && pushTarget !== enemy);
  const fullReach = route < 0 && pushes >= 3 && pushDistance === pushes + manaStep;
  const relayCarrier =
    held &&
    need === 2 &&
    steps <= tripCost &&
    pushes &&
    (canDrop || routes.stepSources > 0);
  const needsPotion = pushDistance >= pushes + manaStep || (bombThenPush && pushWins);
  const collect = routes.potion >= 0 && canPush && needsPotion;
  if (clearShot && ready && cellOccupancy(u16(cells, firingSquare)) === OCC_MANA) {
    const entrance = midpoint(firingSquare, pool);
    // A swap on the diagonal leaves mana in the only two-step delivery lane.
    const delivery =
      chebyshev(drainer, firingSquare) + 2 + Number(held && drainer === entrance);
    const drop =
      stepAfterSwap && need === 1 ? chebyshev(drainer, entrance) + 2 : Infinity;
    if (mysticSteps + Math.min(delivery, drop) <= steps) route = firingSquare;
  }
  const routeDistance = route < 0 ? Infinity : chebyshev(drainer, route);
  const inRange = pushes && chebyshev(spirit, pool) <= attackLimit + 2;
  const clear = clearShot || (target === pool && drainer === firingSquare && inRange);
  const split =
    needsBoth && target === carrier && pushTarget >= 0 && pushTarget !== carrier;
  const passToPool = drainer === pool && canClear && need === 1 && routeDistance === 2;
  const lateAttack = split && pushApproach(spirit, target) > attackLimit;
  const helpFirst = needsAttack && ((passToPool && pushes) || lateAttack);
  const canShift = deliveryWins && tripCost < steps + readyPushes;
  const longTrip = pushes > 1 && poolSteps > steps && canHelpPickup && enough;
  const walkFirst = longTrip && routeDistance === 2 && pushApproach(spirit, drainer);
  const advance = walkFirst || prioritizePickup || (deliveryWins && clear);
  const takeFirst = target === pool && enough;
  const sharePool = held && needsBoth && pushDistance === 1 && readyPushes;
  const deliverFirst =
    sharePool && (pushTarget === enemy || ally) && poolSteps + approach <= steps;
  const freeExit = clearPoolExit && need === 1 && manaStep;
  const moveAside = clearPoolExit && needsAttack && carrier === pushTarget;
  const thirdPoint = need === 3 && !held && extraDistance === 0;
  const doublePass = thirdPoint && pushes === 2 && routePoints === 2;
  const upgrade = canDrop && need === 3 && poolSteps < steps;
  const dislodge = pushes > 1 && (need === 2 || thirdPoint || upgrade);
  const waiting = ready && !held && !cellConsumable(cell) && poolSteps <= steps;
  const canTake = upgrade || (waiting && enemy >= 0 && chebyshev(drainer, enemy) === 1);
  const tightWalk = pushes && lastStep && route === pool;
  const canDetour = needsAttack && held && !poolCell && poolSteps + 1 < steps;
  return {
    route,
    tripCost,
    routePoints,
    routeDistance,
    pushTarget,
    pushDistance,
    target,
    guard,
    attackLimit,
    mystic,
    firingSquare,
    clearShot,
    needsAttack,
    needsDelivery,
    canClear,
    assist,
    canPush,
    multiPush,
    blockedPool,
    sparePush,
    boostPickup,
    reserve,
    aim,
    approach,
    saveAction,
    spiritPriority,
    manaStep,
    fullReach,
    relayCarrier,
    collect,
    helpFirst,
    canShift,
    advance,
    takeFirst,
    deliverFirst,
    freeExit,
    moveAside,
    doublePass,
    dislodge,
    canTake,
    tightWalk,
    canDetour,
    swapToScore,
    doubleSwap,
    bombThenPush,
  } as const;
}

export type PoolPlan = Exclude<ReturnType<typeof selectPoolTargets>, "all-pools">;
