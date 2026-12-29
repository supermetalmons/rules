import { MONS_MOVES_PER_TURN, TARGET_SCORE } from "../engine/board/config.js";
import { BOARD_SIZE } from "../engine/board/geometry.js";
import { canMoveManaForCounts } from "../engine/rules/legality.js";
import {
  COLOR_COUNT,
  CONS_BOMB,
  DEMON_TARGETS,
  KIND_ANGEL,
  KIND_DEMON,
  KIND_DRAINER,
  KIND_MYSTIC,
  KIND_SPIRIT,
  MANA_SUPER,
  MYSTIC_TARGETS,
  NEAREST_POOL,
  OCC_MANA,
  OCC_MON,
  POOL_DISTANCE,
  SPIRIT_TARGETS,
  SQ_MON_BASE,
  cellConsumable,
  cellCooldown,
  cellMana,
  cellMonColor,
  cellMonKind,
  cellOccupancy,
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
  awakeAngelGuards,
  canUseAction,
  manaMoveAllowed,
  moveAux,
  moveFrom,
  moveModifier,
  moveTo,
  moveType,
  reachablePotion,
  walkDistance,
  type FastPosition,
} from "./state.js";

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

const pushApproach = (from: number, target: number) =>
  Math.abs(chebyshev(from, target) - 2);

function pushSteps(from: number, target: number, pool: number, manaStep: number) {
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
    if (at < 0 || !moveOrder.isEnemyAwakeMon(u16(cells, at), active)) continue;
    const distance = chebyshev(at, goal);
    if (distance >= nearest || chebyshev(from, at) + distance !== trip) continue;
    target = at;
    nearest = distance;
  }
  return target;
}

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

export function generatePoolFinishes(
  position: FastPosition,
  moves: Int32Array,
  keys: Int32Array,
  pool: number,
): number {
  const { active, cells, monLocations, manaCount, manaIndices } = position;
  const need = TARGET_SCORE - (active ? position.blackScore : position.whiteScore);
  const steps = MONS_MOVES_PER_TURN - position.monsMoves;
  const spirit = i32(monLocations, monId(KIND_SPIRIT, active));
  const drainer = i32(monLocations, monId(KIND_DRAINER, active));
  const potion = steps > 0 && spirit >= 0 ? reachablePotion(position, steps) : -1;
  const poolCell = u16(cells, pool);
  const occupied = moveOrder.isEnemyAwakeMon(poolCell, active);
  const acceptsMana = manaMoveAllowed(position, pool);
  const action = canUseAction(position);
  const bombThenPush = occupied && action;
  const readyPushes = spiritActions(position, active, spirit);
  const pushes =
    (potion < 0 ? readyPushes : spiritActions(position, active, spirit, 1)) ||
    Number(action && cellConsumable(u16(cells, spirit)) === CONS_BOMB);
  const maxTrip = steps + 2 * pushes;
  const cell = u16(cells, drainer);
  const held = cellMana(cell);
  const twoPointRelay =
    pushes > 1 && (need === 2 ? !held || held === active + 1 : !held && need === 3);
  const canStep = canMoveManaForCounts(position.firstTurn, position.manaMoves);
  const heldPoints = held && manaScoreValue(held, active);
  const stepAfterSwap = canStep && held === active + 1;
  const canDrop = stepAfterSwap && need > 1;
  const oneShort = canDrop && need === 2;
  const poolSteps = drainer < 0 ? Infinity : chebyshev(drainer, pool);
  const swapToScore = stepAfterSwap && poolSteps <= 2 && occupied && acceptsMana;
  const doubleSwap = !occupied && poolSteps === 1 && steps >= 4 && need > 2;
  const canExchange = canDrop && poolSteps === 1 && pushes;
  const canReturn = held && !canDrop && poolSteps + 2 <= steps;
  const ready = drainer >= 0 && (held !== 0 || cellCooldown(cell) === 0);
  let route = held && poolSteps <= steps + pushes ? pool : -1;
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
  const enemy = i32(monLocations, monId(KIND_DRAINER, active ^ 1));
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
    if (!reserved && poolSteps <= steps + pushes && trip + setup <= maxTrip) {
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
  if ((route < 0 && pushTarget < 0) || available < need) return 0;
  if (twoPointRelay && routePoints === 2 && tripCost > steps && pushPoints < 2) {
    pushTarget = -1;
    pushPoints = 0;
  }
  // A swap can leave the carried mana one regular step from scoring.
  // Otherwise each extra Drainer delivery needs a trip out from a pool and back.
  const scores = Math.ceil(need / 2);
  const needsDrainer = scores > 1 && extraDistance * scores > pushes;
  if (needsDrainer && firstTrip + 2 * extraDistance * (scores - 1) > maxTrip) return 0;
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
    return moveOrder.generateFinishes(position, moves, keys);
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
  const shortfall = held && route === pool && heldPoints < need;
  const saveAction = shortfall && (!canDrop || pushTarget < 0) && spareWalk;
  const canHelpPickup = !held && pushTarget < 0 && approach + tripCost <= maxTrip;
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
    (!held && stepPool >= 0 && !stepReady && route < 0 && multiPush) ||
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
  const manaStep = Number(canStep && pushPoints === 1 && pushTarget !== enemy);
  const fullReach = route < 0 && pushes >= 3 && pushDistance === pushes + manaStep;
  const relayCarrier =
    held && need === 2 && steps <= tripCost && pushes && (canDrop || stepSources > 0);
  const needsPotion = pushDistance >= pushes + manaStep || (bombThenPush && pushWins);
  const collect = potion >= 0 && canPush && needsPotion;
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
  let openRoute: boolean | undefined;
  const canDetour = needsAttack && held && !poolCell && poolSteps + 1 < steps;
  const count = moveOrder.generateMoves(position, moves, keys);
  let write = 0;
  for (let i = 0; i < count; i++) {
    const move = i32(moves, i);
    const type = moveType(move);
    const from = moveFrom(move);
    const to = moveTo(move);
    let key = i32(keys, i);
    if (held && type === MOVE_MON && from === drainer && to === pool) {
      if (exchange >= 0) key = 1;
      else if (multiPush && (need >= 4 || (canDrop && steps > 1 && pushDistance === 2)))
        key += 1 << 12;
    } else if (key < moveOrder.SCORE_KEY) {
      const targetCell = u16(cells, to);
      const mana = cellMana(targetCell);
      const opponent = moveOrder.isEnemyAwakeMon(targetCell, active);
      const path = route < 0 ? Infinity : via(drainer, from, route);
      const onRoute = route >= 0 && path === routeDistance;
      const detour = canDetour && path === poolSteps + 1;
      const inWay = canShift && mana && mana !== held;
      const obstacle = opponent || (type === MOVE_SPIRIT && inWay);
      const canBlock = !needsAttack && obstacle && route >= 0;
      const blocker = canBlock && via(drainer, to, route) === routeDistance;
      const checkPath = blocker || (type === MOVE_SPIRIT && to === route) || tightWalk;
      if (checkPath)
        openRoute ??=
          walkDistance(position, drainer, route, routeDistance) === routeDistance;
      if (type === MOVE_MON) {
        const origin = from === spirit ? potion : spirit;
        const toPotion = collect ? chebyshev(from, potion) : 0;
        const leavesEntrance = chebyshev(from, pool) === 1 && chebyshev(to, pool) > 1;
        if (
          collect &&
          chebyshev(to, potion) < toPotion &&
          pushSteps(origin, pushTarget, pool, manaStep) <= steps - toPotion &&
          (moveModifier(move) !== MOD_BOMB || (bombThenPush && from === spirit))
        ) {
          const restoresAction = pushes === 1 && from === spirit && to === potion;
          const priority = needsDelivery && !restoresAction ? 18_000 : 180_000;
          key = priority - chebyshev(to, potion) * 2 + Number(from === spirit);
        } else if (from === pool) {
          key = blockedPool ? 1 : 100_000;
          if (blockedPool && !sparePush && !closeFinish)
            key = 100_000 + chebyshev(to, spirit);
          if (held && need > 2 && chebyshev(drainer, to) >= poolSteps) key += 256;
          if (from === drainer && route >= 0) {
            const pickup = need > 1 && carrier >= 0 ? 90_000 : 25_000;
            key = pickup - chebyshev(route, to) * 256;
          }
        } else if (from === drainer && route >= 0) {
          const distance = chebyshev(to, pool);
          const remaining = chebyshev(to, route);
          const checkWalk = held && remaining <= MONS_MOVES_PER_TURN;
          key = 60_000 - remaining * 128 - distance * 16;
          const inReach = pushes && chebyshev(spirit, to) === 2;
          if (inReach) key += boostPickup ? 20_000 : 10;
          const bypass = tightWalk && inReach && !openRoute && remaining === steps;
          if (bypass && walkDistance(position, to, pool, steps, from) === steps)
            key += 30_000;
          if (deliverFirst && distance < poolSteps) key += 100_000;
          else if (remaining >= routeDistance) key -= 20_000;
          else if (advance || (takeFirst && to === route)) key += 70_000;
          else if (checkWalk) {
            const walk = walkDistance(position, to, route, remaining, from);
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
            const equal = manaScoreValue(mana, active) === heldPoints;
            if (swapToScore) key += 95_000;
            if (swap && doubleSwap && distance === 2)
              key = moveOrder.SCORE_KEY + (1 << 20);
            else if (swap && canRelay && (stepSources > 1 || to !== stepFrom))
              key += 80_000;
            else if (canDrop && mana !== held) key += 10_000;
            else if (canDrop || to !== route || !equal) key -= 30_000;
          }
        } else if (moveAside && leavesEntrance) {
          key = 90_000;
        } else if (clearShot && from === firingSquare && from !== mystic) {
          key = 85_000;
        } else if (canClear && (onRoute || detour) && via(drainer, to, route) > path) {
          key = 100_000;
        } else if (needsAttack && !(from === spirit && helpFirst)) {
          const walk = attackSteps(position, move, target, guard);
          if (walk >= attackLimit) continue;
          const kind = cellMonKind(u16(cells, from));
          key = 70_000 - walk * 128;
          if (kind === KIND_MYSTIC) key += 192;
          if (kind === KIND_SPIRIT) key += guard >= 0 ? 1_050 : 32;
          if (multiPush && from === spirit && chebyshev(to, pushTarget) === 2)
            key += 64;
        } else if (from === spirit && pushes) {
          const reach = chebyshev(to, aim);
          if (route < 0 && strongTargets < 2 && approach >= steps && reach > steps + 1)
            continue;
          const distance = chebyshev(to, pool);
          key = spiritPriority - Math.abs(reach - 2) * 128 - distance * 32;
          if (doublePass && chebyshev(to, drainer) === 2 && chebyshev(to, route) === 2)
            key += 200_000;
          if (fullReach && reach === 2) key += Math.min(distance, 3 + manaStep) * 64;
          if (blockedPool || (route < 0 && multiPush)) {
            const row = Math.trunc(to / BOARD_SIZE) - Math.trunc(pool / BOARD_SIZE);
            key -= Math.abs(row) + Math.abs((to % BOARD_SIZE) - (pool % BOARD_SIZE));
          }
        } else if (
          canPush &&
          chebyshev(spirit, from) + pushApproach(from, pushTarget) < steps
        ) {
          key = 1;
        } else if (
          (from === stepPool && routePoints === 1 && tripCost < steps) ||
          (adjacentStep && chebyshev(from, pool) === 2) ||
          leavesEntrance ||
          (onRoute && via(drainer, to, route) > routeDistance)
        ) {
          key = 40_000;
        } else continue;
      } else if (
        (type === MOVE_BOMB && from === spirit && pushTarget >= 0) ||
        (type === MOVE_DEMON && (from === pool || onRoute)) ||
        (type !== MOVE_SPIRIT && canClear && via(drainer, to, pool) <= steps) ||
        to === pool ||
        to === target ||
        (to === guard && (type !== MOVE_SPIRIT || pushes > 1))
      ) {
        key = 200_000;
      } else if (blocker) {
        const clears =
          !openRoute &&
          walkDistance(position, drainer, route, routeDistance, to) === routeDistance;
        key = mana || clears ? 200_000 : 12_000;
      } else if (type === MOVE_SPIRIT) {
        const dest = moveAux(move);
        const next = pushApproach(from, dest);
        const distance = chebyshev(dest, pool);
        const progress = chebyshev(to, pool) - distance;
        const walk = ready && mana ? chebyshev(dest, drainer) : Infinity;
        const trip = walk + distance;
        const reroute = to === route && trip === tripCost && !openRoute;
        const advances = progress > 0 || walk < chebyshev(to, drainer) || reroute;
        const gain =
          to === drainer && route >= 0 ? routeDistance - chebyshev(dest, route) : -1;
        const swap = cellMana(u16(cells, dest));
        const drop =
          mana === active + 1 ? need === 2 && swap === mana : swap && canTake;
        const help = assist && mana === active + 1 && u8(POOL_DISTANCE, to) === 2;
        if (freeExit && distance > 1 && chebyshev(to, pool) === 1 && opponent) {
          key = 90_000;
        } else if (dislodge && to === enemy && mana && drop) {
          key = 180_000 - distance * 32 - next;
        } else if (reserve && mana === active + 1) {
          key = 100;
        } else if (gain > 0 || (gain === 0 && tripCost >= steps)) {
          key = (needsAttack || saveAction ? 8_000 : 100_000) - distance * 32 - next;
        } else if (help && u8(POOL_DISTANCE, dest) === 1) {
          key = needsAttack || collect ? 210_000 : 115_000;
          const canSwap = held && need > 2 && route >= 0;
          if (canSwap && via(route, dest, pool) === chebyshev(route, pool))
            key -= 1_000;
        } else if (to === pushTarget && progress >= (sparePush ? 0 : 1)) {
          const clearFirst = needsAttack && !(sparePush && pushDistance === 1);
          key = (clearFirst ? 9_000 : 120_000) - next;
          if (ready && need > pushPoints) key -= walk * 32;
        } else if (ready && mana && advances) {
          const relay =
            (to === route || to === exchange) && next === 0 && trip + 2 <= maxTrip;
          let priority = trip <= steps || relay ? 110_000 : 20_000;
          const save = held && multiPush && to !== pushTarget;
          if (save || (relayCarrier && trip > steps)) priority = 8_000;
          key = (needsAttack ? 7_000 : priority) - distance * 32 - next;
        } else if (multiPush) {
          const before = chebyshev(pushTarget, to);
          if (before >= chebyshev(pushTarget, from)) continue;
          if (before > chebyshev(pushTarget, dest)) continue;
          const clears =
            route < 0 && !poolCell && pushDistance < readyPushes && opponent;
          key = (clears ? 85_000 : 15_000) + distance;
        } else continue;
      } else continue;
    }
    keys[write] = key;
    moves[write++] = move;
  }
  return write;
}
