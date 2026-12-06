// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules forward from
// a fresh world, steered by a simple autopilot (fly to the nearest uncharted system, slow down,
// hold the survey; detour to a station when the tank runs low), so the frame is what a real
// survey looks like and the same seed always gives the same frame.
import { SHIP, STATION, STEP, SURVEY } from './config.js';
import { nearestStation, nearestUncharted } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 2;
const PLAY_LIMIT_SECONDS = 240;
const END_LIMIT_SECONDS = 1200;
const LOW_FUEL = 32;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function wrapAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

/** Steer toward a point, slowing on approach and veering away from nearby asteroids. */
function steerToward(state, targetX, targetY) {
  const ship = state.ship;
  let aimX = targetX - ship.x;
  let aimY = targetY - ship.y;
  for (const rock of state.map.asteroids) {
    const awayX = ship.x - rock.x;
    const awayY = ship.y - rock.y;
    const safe = rock.radius + 80;
    const distSq = awayX * awayX + awayY * awayY;
    if (distSq < safe * safe && distSq > 0) {
      const dist = Math.sqrt(distSq);
      aimX += (awayX / dist) * (safe - dist) * 1.8;
      aimY += (awayY / dist) * (safe - dist) * 1.8;
    }
  }
  const dist = Math.hypot(targetX - ship.x, targetY - ship.y);
  const diff = wrapAngle(Math.atan2(aimY, aimX) - ship.angle);
  const turn = clamp(diff * 2.6, -1, 1);
  const speed = Math.hypot(ship.vx, ship.vy);
  const wanted = Math.min(SHIP.maxSpeed * 0.9, dist * 0.7 + 24);
  const along = dist > 0 ? (ship.vx * (targetX - ship.x) + ship.vy * (targetY - ship.y)) / dist : 0;
  return {
    turn,
    thrust: Math.abs(diff) < 0.5 && along < wanted,
    brake: speed > wanted + 50 && along > 0,
    action: false,
  };
}

/** Hold position near the planet being scanned: brake drift, nudge back if sliding away. */
function holdScan(state, system) {
  const ship = state.ship;
  const speed = Math.hypot(ship.vx, ship.vy);
  const dist = Math.hypot(system.x - ship.x, system.y - ship.y);
  if (dist > system.radius + SURVEY.range * 0.7) return steerToward(state, system.x, system.y);
  return { turn: 0, thrust: false, brake: speed > 60, action: false };
}

/** One step of the autopilot's hands: survey, refuel when low, otherwise fly to the next system. */
function autopilot(state) {
  const ship = state.ship;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (state.scanning !== null) {
    return holdScan(state, state.map.systems[state.scanning.systemId]);
  }
  const lowFuel = state.fuel < LOW_FUEL;
  const station = nearestStation(state);
  if (lowFuel && station !== null && state.docked === null) {
    const dist = Math.hypot(station.x - ship.x, station.y - ship.y);
    if (dist <= STATION.dockRange && speed <= SURVEY.maxSpeedToStart) {
      return { turn: 0, thrust: false, brake: false, action: true };
    }
    return steerToward(state, station.x, station.y);
  }
  const target = nearestUncharted(state);
  if (target === null) return { turn: 0, thrust: false, brake: true, action: false };
  const dist = Math.hypot(target.x - ship.x, target.y - ship.y);
  if (dist <= target.radius + SURVEY.range && speed <= SURVEY.maxSpeedToStart) {
    return { turn: 0, thrust: false, brake: false, action: true };
  }
  return steerToward(state, target.x, target.y);
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and return the
 * screen to draw over it and the best score to show. The play scene stops mid-survey with two
 * systems charted; the end scene flies the whole survey to its conclusion.
 */
export function stageShot(name, world) {
  world.reset();
  const idle = { turn: 0, thrust: false, brake: false, action: false };
  if (name !== 'play' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) world.step(STEP, idle);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_LIMIT_SECONDS;
  for (let index = 0; index < limit / STEP; index += 1) {
    world.step(STEP, autopilot(world.state));
    if (world.state.over !== null) break;
    if (name === 'play' && world.state.charted >= 3 && world.state.scanning !== null
      && world.state.map.systems[world.state.scanning.systemId].scanProgress >= 0.45) break;
  }
  const over = world.state.over !== null;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
