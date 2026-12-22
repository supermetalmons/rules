import { MONS_MOVES_PER_TURN, TARGET_SCORE } from "../engine/board/config.js";
import { BOARD_SIZE } from "../engine/board/geometry.js";
import { canMoveManaForCounts } from "../engine/rules/legality.js";
import {
  COLOR_COUNT,
  CONS_BOMB,
  CONS_BOTH,
  DEMON_TARGETS,
  KIND_ANGEL,
  KIND_DEMON,
  KIND_DRAINER,
  KIND_MYSTIC,
  KIND_SPIRIT,
  MYSTIC_TARGETS,
  OCC_MON,
  POOL_DISTANCE,
  SPIRIT_TARGETS,
  cellConsumable,
  cellCooldown,
  cellMana,
  cellMonColor,
  cellMonKind,
  cellOccupancy,
  chebyshev,
  i32,
  makeConsumableCell,
  manaScoreValue,
  midpoint,
  monId,
  u16,
  u8,
} from "./board.js";
import { spiritActions, spiritApproachTarget } from "./evaluation.js";
import {
  generateFinishes,
  generateMoves,
  isEnemyAwakeMon,
  SCORE_KEY,
} from "./moves.js";
import {
  MOD_BOMB,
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
  walkDistance,
  type FastPosition,
} from "./state.js";

function reachablePotion(position: FastPosition, steps: number): number {
  const { cells, monLocations, active } = position;
  let best = steps + 1;
  let item = -1;
  const token = makeConsumableCell(CONS_BOTH);
  for (let i = cells.indexOf(token); i >= 0; i = cells.indexOf(token, i + 1)) {
    for (let j = active; j < monLocations.length; j += COLOR_COUNT) {
      const from = i32(monLocations, j);
      if (from < 0 || cellCooldown(u16(cells, from))) continue;
      const distance = chebyshev(from, i);
      if (distance < best) {
        best = distance;
        item = i;
      }
    }
  }
  return item;
}

function attackSteps(
  position: FastPosition,
  from: number,
  to: number,
  target: number,
  guard: number,
): number {
  const cell = u16(position.cells, from);
  if (cellConsumable(cell) === CONS_BOMB) return Math.max(0, chebyshev(to, target) - 3);
  if (!canUseAction(position)) return Infinity;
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
    if (position.cells[origin] !== 0 && origin !== from) continue;
    const between = midpoint(origin, target);
    if (kind === KIND_DEMON && between !== from && position.cells[between]) continue;
    const distance = chebyshev(to, origin);
    if (distance < best && distance < MONS_MOVES_PER_TURN)
      best = walkDistance(position, to, origin, distance, from);
  }
  return best;
}

function pushSteps(from: number, target: number, pool: number, manaStep: number) {
  // The Spirit must reach the first push and get within range of the last one.
  return Math.max(
    Math.abs(chebyshev(from, target) - 2),
    chebyshev(from, pool) - 3 - manaStep,
  );
}

function routeBlocker(
  position: FastPosition,
  drainer: number,
  pool: number,
  trip: number,
) {
  const { cells, monLocations, active } = position;
  if (walkDistance(position, drainer, pool, trip) === trip) return -1;
  let target = -1;
  let nearest = Infinity;
  for (let id = active ^ 1; id < monLocations.length; id += COLOR_COUNT) {
    const at = i32(monLocations, id);
    if (at < 0 || !isEnemyAwakeMon(u16(cells, at), active)) continue;
    const distance = chebyshev(at, pool);
    if (distance < nearest && chebyshev(drainer, at) + distance === trip) {
      target = at;
      nearest = distance;
    }
  }
  return target;
}

export function shouldKeepPool(position: FastPosition, pool: number): boolean {
  const { active, cells, monLocations } = position;
  const at = i32(monLocations, monId(KIND_DRAINER, active ^ 1));
  if (at >= 0 && chebyshev(at, pool) === 1 && cellMana(u16(cells, at)) === active + 1)
    return true;
  const spirit = i32(monLocations, monId(KIND_SPIRIT, active));
  return (
    i32(monLocations, monId(KIND_DRAINER, active)) === pool &&
    spiritActions(position, active, spirit) > 1 &&
    chebyshev(spiritApproachTarget(position, spirit), pool) === 2
  );
}

export function generatePoolFinishes(
  position: FastPosition,
  moves: Int32Array,
  keys: Int32Array,
  pool: number,
): number {
  const { active, cells, monLocations, manaCount, manaIndices } = position;
  const need =
    TARGET_SCORE - (active === 0 ? position.whiteScore : position.blackScore);
  const steps = MONS_MOVES_PER_TURN - position.monsMoves;
  const spirit = i32(monLocations, monId(KIND_SPIRIT, active));
  const drainer = i32(monLocations, monId(KIND_DRAINER, active));
  const potion = steps > 0 && spirit >= 0 ? reachablePotion(position, steps) : -1;
  const pushes = spiritActions(position, active, spirit, Number(potion >= 0));
  const maxTrip = steps + 2 * pushes;
  const cell = u16(cells, drainer);
  const held = cellMana(cell);
  const canStep = canMoveManaForCounts(position.firstTurn, position.manaMoves);
  const canDrop = canStep && held === active + 1 && need > 1;
  const poolSteps = drainer < 0 ? Infinity : chebyshev(drainer, pool);
  const ready = drainer >= 0 && (held !== 0 || cellCooldown(cell) === 0);
  let route = held && poolSteps <= steps + pushes ? pool : -1;
  let tripCost = route < 0 ? Infinity : poolSteps;
  let firstTrip = held ? u8(POOL_DISTANCE, drainer) : Infinity;
  let available = firstTrip <= steps + pushes ? manaScoreValue(held, active) : 0;
  let routePoints = Math.min(need, available);
  const center = midpoint(drainer, pool);
  let extraDistance = canDrop ? 0 : Infinity;
  let pushTarget = -1;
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
    if (!loose) {
      // A Spirit exchange or attack can leave the carried mana on the pickup square.
      const release =
        own && distance > pushes && walk + distance <= steps && canUseAction(position);
      if (release || (own && distance === 1)) carrier = index;
      if (!release) walk = Infinity;
    }
    const trip = walk + distance;
    const step = Number(own && loose && canStep);
    const reach = chebyshev(spirit, index);
    if (
      canDrop &&
      poolSteps === 1 &&
      loose &&
      walk === 2 &&
      pushes &&
      distance === 3 &&
      Math.abs(reach - 2) + distance <= steps
    )
      exchange = index;
    const range = pushes && reach <= steps + 2 ? pushes + step : Number(own);
    if (walk + nearest <= maxTrip || nearest <= range) available += points;
    firstTrip = Math.min(firstTrip, walk + nearest);
    extraDistance = Math.min(extraDistance, nearest - step);
    const reserved =
      step && need > 2 && distance === 1 && manaMoveAllowed(position, pool);
    // Saving two steps per push requires reaching the loose mana before pickup.
    const setup = trip > steps + pushes ? Math.abs(reach - 2) : 0;
    if (!reserved && poolSteps <= steps + pushes && trip + setup <= maxTrip) {
      const value = Math.min(need, points);
      const relativeCost = trip * routePoints - tripCost * value;
      const exchangeFirst = !held && step && need > 1 && poolSteps === 1;
      const offset = chebyshev(index, center) - chebyshev(route, center);
      const preference =
        routePoints - value ||
        Number(canDrop && step && route === pool && pushes > 1 && distance === 2) ||
        (exchangeFirst ? -offset : offset) ||
        walk - chebyshev(drainer, route);
      if (relativeCost < 0 || (relativeCost === 0 && preference < 0)) {
        route = index;
        routePoints = value;
        tripCost = trip;
      }
    }
    const nearer =
      points === 2 &&
      (cells[pool] !== 0 || !loose) &&
      distance < chebyshev(pushTarget, pool);
    const quicker = nearer || (reach === 2 && chebyshev(spirit, pushTarget) !== 2);
    if (
      distance <= range &&
      (points > pushPoints || (points === pushPoints && quicker))
    ) {
      pushTarget = index;
      pushPoints = points;
    }
  }
  if ((route < 0 && pushTarget < 0) || available < need) return 0;
  // A swap can leave the carried mana one regular step from scoring.
  // Otherwise each extra Drainer delivery needs a trip out from a pool and back.
  const scores = Math.ceil(need / 2);
  const needsDrainer = scores > 1 && extraDistance * scores > pushes;
  if (needsDrainer && firstTrip + 2 * extraDistance * (scores - 1) > maxTrip) return 0;
  const open = pushTarget >= 0 && manaMoveAllowed(position, pool);
  const poolCell = u16(cells, pool);
  const deliveryWins = route === pool && routePoints === need;
  let target = held && deliveryWins ? -1 : carrier;
  if (!open && isEnemyAwakeMon(poolCell, active)) target = pool;
  if (target < 0 && deliveryWins && tripCost < steps) {
    target = routeBlocker(position, drainer, pool, tripCost);
  }
  const stepReady = open && pushPoints === 1 && chebyshev(pushTarget, pool) === 1;
  if (need > 1 && route < 0 && stepReady && carrier !== pushTarget)
    return generateFinishes(position, moves, keys);
  const needsAttack = target >= 0;
  const clearPoolExit =
    pushes > 0 &&
    pushTarget >= 0 &&
    chebyshev(pushTarget, pool) === 1 &&
    cellOccupancy(poolCell) === OCC_MON &&
    cellMonColor(poolCell) === active;
  const guard =
    needsAttack && awakeAngelGuards(position, active ^ 1, target)
      ? i32(monLocations, monId(KIND_ANGEL, active ^ 1))
      : -1;
  const needsDelivery = route >= 0 && pushPoints < need;
  const attackLimit = needsDelivery ? steps - tripCost : steps;
  const assist = need > 1 && pushPoints < need && (!needsAttack || pushes > 1);
  const multiPush = pushes > 1 && pushTarget >= 0;
  const blockedPool =
    multiPush && cells[pool] !== 0 && chebyshev(spirit, pool) === steps + 2;
  const sparePush = blockedPool && chebyshev(pushTarget, pool) < pushes;
  const boostPickup = !needsAttack && (!held || (canDrop && route !== pool));
  const reservePushes =
    multiPush &&
    needsDelivery &&
    routePoints === need &&
    (route === pool ? tripCost > steps : !held && tripCost >= steps + pushes);
  let aim = pushTarget >= 0 ? pushTarget : route === pool ? drainer : route;
  if (exchange >= 0) aim = exchange;
  const approach = Math.abs(chebyshev(spirit, aim) - 2);
  const saveAction =
    held &&
    (!canDrop || pushTarget < 0) &&
    route === pool &&
    manaScoreValue(held, active) < need &&
    poolSteps + (multiPush && !stepReady ? approach : 0) <= steps;
  const canHelpPickup = !held && pushTarget < 0 && approach + tripCost <= maxTrip;
  const canBoost = tripCost === steps + 1 || (!held && chebyshev(spirit, route) <= 3);
  const separatePickup =
    !held && multiPush && route !== pushTarget && extraDistance > 0;
  const assistNow =
    tripCost > steps
      ? canHelpPickup || (multiPush && stepReady && canBoost)
      : separatePickup && tripCost + approach > steps;
  const urgent =
    exchange >= 0 ||
    pushPoints >= need ||
    (needsDelivery && assistNow) ||
    (pushPoints === 2 && (extraDistance === 0 || approach + firstTrip <= steps));
  const spiritPriority = urgent ? 75_000 : 30_000;
  const manaStep = Number(canStep && pushPoints === 1 && pushTarget !== enemy);
  const collect =
    potion >= 0 &&
    pushes &&
    pushTarget >= 0 &&
    chebyshev(pushTarget, pool) >= pushes + manaStep;
  const allyBudget = collect
    ? steps - pushSteps(spirit, pushTarget, pool, manaStep)
    : -1;
  const spiritBudget = collect
    ? steps - pushSteps(potion, pushTarget, pool, manaStep)
    : -1;
  const routeDistance = route < 0 ? Infinity : chebyshev(drainer, route);
  let openRoute: boolean | undefined;
  const count = generateMoves(position, moves, keys);
  let write = 0;
  for (let i = 0; i < count; i++) {
    const move = i32(moves, i);
    const type = moveType(move);
    const from = moveFrom(move);
    const to = moveTo(move);
    let key = i32(keys, i);
    if (held && type === MOVE_MON && from === drainer && to === pool) {
      if (exchange >= 0) key = 1;
      else if (canDrop && multiPush && steps > 1 && chebyshev(pushTarget, pool) === 2)
        key += 1 << 12;
    } else if (key < SCORE_KEY) {
      const targetCell = u16(cells, to);
      const mana = cellMana(targetCell);
      const blocker =
        !needsAttack &&
        route >= 0 &&
        isEnemyAwakeMon(targetCell, active) &&
        chebyshev(drainer, to) + chebyshev(to, route) === routeDistance;
      if (
        openRoute === undefined &&
        (blocker || (type === MOVE_SPIRIT && to === route))
      ) {
        openRoute =
          walkDistance(position, drainer, route, routeDistance) === routeDistance;
      }
      if (type === MOVE_MON) {
        if (
          collect &&
          chebyshev(from, potion) <= (from === spirit ? spiritBudget : allyBudget) &&
          chebyshev(to, potion) < chebyshev(from, potion) &&
          moveModifier(move) !== MOD_BOMB
        ) {
          const restoresAction = pushes === 1 && from === spirit && to === potion;
          key =
            (needsDelivery && !restoresAction ? 18_000 : 180_000) -
            chebyshev(to, potion) * 2 +
            Number(from === spirit);
        } else if (from === pool) {
          key = blockedPool ? 1 : 100_000;
          if (blockedPool && !sparePush && !closeFinish)
            key = 100_000 + chebyshev(to, spirit);
          if (from === drainer && route >= 0) {
            const pickup = need > 1 && carrier >= 0 ? 90_000 : 25_000;
            key = pickup - chebyshev(route, to) * 256;
          }
        } else if (from === drainer && route >= 0) {
          const distance = chebyshev(to, pool);
          const remaining = chebyshev(to, route);
          key = 60_000 - remaining * 128 - distance * 16;
          if (pushes && chebyshev(spirit, to) === 2) key += boostPickup ? 20_000 : 10;
          if (remaining >= routeDistance) key -= 20_000;
          else if (
            held &&
            remaining <= MONS_MOVES_PER_TURN &&
            walkDistance(position, to, route, remaining, from) > remaining
          )
            key -= 25;
          if (canDrop && mana && poolSteps === 1 && distance > 1)
            key = distance < steps ? SCORE_KEY + (1 << 19) : 125_000;
          else if (canDrop && !mana && need > 2 && poolSteps === 2 && distance === 1)
            key = 95_000 - remaining;
          else if (held && mana) {
            if (canDrop && mana !== held) key += 10_000;
            else if (
              canDrop ||
              to !== route ||
              manaScoreValue(mana, active) !== manaScoreValue(held, active)
            )
              key -= 30_000;
          }
        } else if (
          clearPoolExit &&
          needsAttack &&
          carrier === pushTarget &&
          chebyshev(from, pool) === 1 &&
          chebyshev(to, pool) > 1
        ) {
          key = 90_000;
        } else if (needsAttack) {
          const walk = attackSteps(position, from, to, target, guard);
          if (walk >= attackLimit) continue;
          const kind = cellMonKind(u16(cells, from));
          const bonus = kind === KIND_MYSTIC ? 192 : kind === KIND_SPIRIT ? 32 : 0;
          key = 70_000 - walk * 128 + bonus;
          if (multiPush && from === spirit && chebyshev(to, pushTarget) === 2)
            key += 64;
        } else if (from === spirit && pushes) {
          key =
            spiritPriority -
            Math.abs(chebyshev(to, aim) - 2) * 128 -
            chebyshev(to, pool) * 32;
          if (blockedPool || (route < 0 && multiPush)) {
            key -= Math.abs((to % BOARD_SIZE) - (pool % BOARD_SIZE));
            key -= Math.abs(
              Math.trunc(to / BOARD_SIZE) - Math.trunc(pool / BOARD_SIZE),
            );
          }
        } else if (
          pushes &&
          pushTarget >= 0 &&
          chebyshev(spirit, from) + Math.abs(chebyshev(from, pushTarget) - 2) < steps
        ) {
          key = 1;
        } else if (
          (chebyshev(from, pool) === 1 && chebyshev(to, pool) > 1) ||
          (route >= 0 &&
            chebyshev(drainer, from) + chebyshev(from, route) === routeDistance &&
            chebyshev(drainer, to) + chebyshev(to, route) > routeDistance)
        ) {
          key = 40_000;
        } else continue;
      } else if (
        (type === MOVE_DEMON && from === pool) ||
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
        const next = Math.abs(chebyshev(from, dest) - 2);
        const distance = chebyshev(dest, pool);
        const progress = chebyshev(to, pool) - distance;
        const walk = ready && mana ? chebyshev(dest, drainer) : Infinity;
        const trip = walk + distance;
        const detour = to === route && trip === tripCost && !openRoute;
        const gain =
          to === drainer && route >= 0 ? routeDistance - chebyshev(dest, route) : -1;
        if (
          clearPoolExit &&
          need === 1 &&
          manaStep &&
          distance > 1 &&
          chebyshev(to, pool) === 1 &&
          isEnemyAwakeMon(targetCell, active)
        ) {
          key = 90_000;
        } else if (reservePushes && mana === active + 1) {
          key = 100;
        } else if (gain > 0 || (gain === 0 && tripCost >= steps)) {
          key = (needsAttack || saveAction ? 8_000 : 100_000) - distance * 32 - next;
        } else if (
          assist &&
          mana === active + 1 &&
          u8(POOL_DISTANCE, to) === 2 &&
          u8(POOL_DISTANCE, dest) === 1
        ) {
          key = needsAttack ? 210_000 : 115_000;
        } else if (to === pushTarget && progress >= (sparePush ? 0 : 1)) {
          key =
            (needsAttack ? 9_000 : 120_000) -
            next -
            (ready && need > pushPoints ? walk * 32 : 0);
        } else if (
          ready &&
          mana &&
          (progress > 0 || walk < chebyshev(to, drainer) || detour)
        ) {
          const relay = to === route && next === 0 && trip <= maxTrip - 2;
          const saveForTarget = held && multiPush && to !== pushTarget;
          const priority = saveForTarget
            ? 8_000
            : trip <= steps || relay
              ? 110_000
              : 20_000;
          key = (needsAttack ? 7_000 : priority) - distance * 32 - next;
        } else if (
          multiPush &&
          chebyshev(pushTarget, to) < chebyshev(pushTarget, from) &&
          chebyshev(pushTarget, dest) >= chebyshev(pushTarget, to)
        ) {
          const clears =
            route < 0 &&
            !cells[pool] &&
            chebyshev(pushTarget, pool) < pushes &&
            isEnemyAwakeMon(targetCell, active);
          key = (clears ? 85_000 : 15_000) + distance;
        } else continue;
      } else continue;
    }
    keys[write] = key;
    moves[write++] = move;
  }
  return write;
}
