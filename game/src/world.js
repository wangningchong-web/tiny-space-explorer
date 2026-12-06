// The game's rules and state, with no drawing and no browser in it: the survey ship's flight,
// fuel and hull, planet surveys, station docking, hazards, the discovery log and the win and
// lose conditions. step() advances one fixed step and returns what happened as bit flags, so the
// caller can react without the world knowing about screens or sound.
import { FUEL, HULL, SCORE, SHIP, SHIP_NAME, START_CREDITS, STATION, SURVEY, WORLD } from './config.js';
import { generateStarMap } from './starmap.js';

export const EVENT_SCAN_START = 1;
export const EVENT_CHARTED = 2;
export const EVENT_DOCKED = 4;
export const EVENT_HIT = 8;
export const EVENT_DERELICT = 16;
export const EVENT_WIN = 32;
export const EVENT_OVER = 64;
export const EVENT_SCAN_LOST = 128;

const LOG_LIMIT = 48;
const DERELICT_RANGE = 80;
const GAS_GRAVITY_RANGE = 320;
const GAS_GRAVITY_PULL = 110;
const ANOMALY_PULL = 45;

function distance(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Wrap an angle to [-PI, PI] so steering always takes the short way round. */
function wrapAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** The nearest system not yet charted, or null when the survey is complete. */
export function nearestUncharted(state) {
  let best = null;
  let bestDistance = Infinity;
  for (const system of state.map.systems) {
    if (system.charted) continue;
    const d = distance(state.ship.x, state.ship.y, system.x, system.y);
    if (d < bestDistance) {
      bestDistance = d;
      best = system;
    }
  }
  return best;
}

/** The nearest station to the ship. */
export function nearestStation(state) {
  let best = null;
  let bestDistance = Infinity;
  for (const station of state.map.stations) {
    const d = distance(state.ship.x, state.ship.y, station.x, station.y);
    if (d < bestDistance) {
      bestDistance = d;
      best = station;
    }
  }
  return best;
}

export function createWorld(random) {
  const map = generateStarMap(random);
  const ship = { x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2, thrusting: false };
  const state = {
    map,
    ship,
    fuel: FUEL.capacity,
    hull: HULL.capacity,
    samples: 0,
    credits: START_CREDITS,
    score: 0,
    charted: 0,
    log: [],
    scanning: null, // { systemId } while a survey scan is running
    docked: null, // station id while docked
    course: null, // { x, y } the autopilot is steering to, set by a mouse click
    time: 0,
    invulnerable: 0,
    strandedTimer: 0,
    insideAnomaly: false,
    over: null, // null while playing; then 'win', 'hull' or 'stranded'
    message: '',
    messageUntil: 0,
  };

  function addLog(text, kind) {
    state.log.push({ text, kind });
    if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT);
  }

  function showMessage(text, seconds) {
    state.message = text;
    state.messageUntil = state.time + seconds;
  }

  function reset() {
    ship.x = map.home.x + 70;
    ship.y = map.home.y + 46;
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = -Math.PI / 2;
    ship.thrusting = false;
    for (const system of map.systems) {
      system.charted = false;
      system.scanProgress = 0;
    }
    map.derelict.found = false;
    state.fuel = FUEL.capacity;
    state.hull = HULL.capacity;
    state.samples = 0;
    state.credits = START_CREDITS;
    state.score = 0;
    state.charted = 0;
    state.log = [];
    state.scanning = null;
    state.docked = null;
    state.course = null;
    state.time = 0;
    state.invulnerable = 0;
    state.strandedTimer = 0;
    state.insideAnomaly = false;
    state.over = null;
    state.message = '';
    state.messageUntil = 0;
    addLog(`${SHIP_NAME} undocked from Kestrel Dock.`, 'info');
    addLog(`Survey order: chart all ${map.systems.length} systems.`, 'info');
  }

  /** Point the course autopilot at a world position (a mouse click on the map). */
  function setCourse(x, y) {
    state.course = { x: clamp(x, 0, WORLD.width), y: clamp(y, 0, WORLD.height) };
  }

  function clearCourse() {
    state.course = null;
  }

  /** The course autopilot's hands on the controls: steer to the course point, slow on arrival. */
  function courseInput() {
    const course = state.course;
    const dx = course.x - ship.x;
    const dy = course.y - ship.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 48) {
      state.course = null;
      return { turn: 0, thrust: false, brake: true };
    }
    const desired = Math.atan2(dy, dx);
    const diff = wrapAngle(desired - ship.angle);
    const turn = clamp(diff * 2.4, -1, 1);
    const speed = Math.sqrt(ship.vx * ship.vx + ship.vy * ship.vy);
    const approachSpeed = Math.min(SHIP.maxSpeed * 0.85, dist * 0.75 + SHIP.courseArriveSpeed);
    const along = (ship.vx * dx + ship.vy * dy) / (dist || 1);
    const thrust = Math.abs(diff) < 0.55 && along < approachSpeed;
    const brake = speed > approachSpeed + 40 && along > 0;
    return { turn, thrust, brake };
  }

  /** Gravity from gas giants and the slow pull of the anomalies, applied as acceleration. */
  function applyGravity(dt) {
    for (const system of map.systems) {
      if (system.type.kind !== 'gas') continue;
      const d = distance(ship.x, ship.y, system.x, system.y);
      if (d > system.radius && d < GAS_GRAVITY_RANGE) {
        const pull = GAS_GRAVITY_PULL * (1 - d / GAS_GRAVITY_RANGE);
        ship.vx += ((system.x - ship.x) / d) * pull * dt;
        ship.vy += ((system.y - ship.y) / d) * pull * dt;
      }
    }
    for (const anomaly of map.anomalies) {
      const d = distance(ship.x, ship.y, anomaly.x, anomaly.y);
      if (d > 10 && d < anomaly.radius * 1.8) {
        const pull = ANOMALY_PULL * (1 - d / (anomaly.radius * 1.8));
        ship.vx += ((anomaly.x - ship.x) / d) * pull * dt;
        ship.vy += ((anomaly.y - ship.y) / d) * pull * dt;
      }
    }
  }

  /** Asteroid collisions: shove the ship out, bounce it, and dent the hull (once per grace). */
  function collideAsteroids() {
    let events = 0;
    for (const rock of map.asteroids) {
      const d = distance(ship.x, ship.y, rock.x, rock.y);
      const minDist = rock.radius + SHIP.radius;
      if (d >= minDist || d === 0) continue;
      const nx = (ship.x - rock.x) / d;
      const ny = (ship.y - rock.y) / d;
      ship.x = rock.x + nx * minDist;
      ship.y = rock.y + ny * minDist;
      const into = ship.vx * nx + ship.vy * ny;
      if (into < 0) {
        ship.vx -= 1.35 * into * nx;
        ship.vy -= 1.35 * into * ny;
      }
      if (state.invulnerable === 0) {
        state.hull = Math.max(0, state.hull - HULL.asteroidHit);
        state.invulnerable = HULL.invulnerableAfterHit;
        addLog(`Asteroid strike! Hull ${Math.round(state.hull)}%.`, 'warn');
        showMessage('Asteroid strike!', 1.6);
        events |= EVENT_HIT;
      }
    }
    return events;
  }

  /** Radiation inside an anomaly eats the hull; the log warns once on entry. */
  function applyRadiation(dt) {
    let inside = false;
    for (const anomaly of map.anomalies) {
      if (distance(ship.x, ship.y, anomaly.x, anomaly.y) < anomaly.radius) inside = true;
    }
    if (inside) {
      state.hull = Math.max(0, state.hull - HULL.radiationPerSecond * dt);
      if (!state.insideAnomaly) {
        addLog('Radiation spike — hull taking damage!', 'warn');
        showMessage('Radiation! Hull damage', 1.8);
      }
    }
    state.insideAnomaly = inside;
  }

  /** Begin a survey of the nearest uncharted planet in range, if the ship is slow enough. */
  function tryStartScan() {
    const speed = Math.sqrt(ship.vx * ship.vx + ship.vy * ship.vy);
    if (speed > SURVEY.maxSpeedToStart) {
      showMessage('Too fast to survey — slow down', 1.6);
      return 0;
    }
    let best = null;
    let bestDistance = Infinity;
    for (const system of map.systems) {
      if (system.charted) continue;
      const d = distance(ship.x, ship.y, system.x, system.y);
      if (d <= system.radius + SURVEY.range && d < bestDistance) {
        bestDistance = d;
        best = system;
      }
    }
    if (best === null) return 0;
    state.scanning = { systemId: best.id };
    showMessage(`Surveying ${best.name}…`, 2);
    return EVENT_SCAN_START;
  }

  /** Advance the running scan; drifting out of range or speeding up loses the lock. */
  function advanceScan(dt) {
    if (state.scanning === null) return 0;
    const system = map.systems[state.scanning.systemId];
    const d = distance(ship.x, ship.y, system.x, system.y);
    const speed = Math.sqrt(ship.vx * ship.vx + ship.vy * ship.vy);
    const locked = d <= system.radius + SURVEY.range && speed <= SURVEY.maxSpeedToScan;
    if (locked) system.scanProgress += dt / SURVEY.seconds;
    else system.scanProgress -= dt / (SURVEY.seconds * 1.5);
    if (system.scanProgress <= 0) {
      system.scanProgress = 0;
      state.scanning = null;
      addLog(`Survey of ${system.name} lost — back in range to retry.`, 'warn');
      return EVENT_SCAN_LOST;
    }
    if (system.scanProgress < 1) return 0;
    system.scanProgress = 1;
    system.charted = true;
    state.scanning = null;
    state.charted += 1;
    state.samples += system.samples;
    state.score += system.type.value + SCORE.chartBonus;
    addLog(`Charted ${system.name} (${system.type.label}) — ${system.finding}. +${system.samples} samples.`, 'chart');
    showMessage(`${system.name} charted! ${state.charted}/${map.systems.length}`, 2.4);
    if (state.charted >= map.systems.length) {
      state.score += Math.round(state.hull) * SCORE.winHullPerPoint + Math.round(state.fuel) * SCORE.winFuelPerUnit;
      state.over = 'win';
      addLog('Survey complete — every system charted!', 'chart');
      return EVENT_CHARTED | EVENT_WIN;
    }
    return EVENT_CHARTED;
  }

  /** Dock at the nearest station in range: sell samples, refuel, repair (free at Kestrel Dock). */
  function tryDock() {
    const speed = Math.sqrt(ship.vx * ship.vx + ship.vy * ship.vy);
    if (speed > SURVEY.maxSpeedToStart) {
      showMessage('Too fast to dock — slow down', 1.6);
      return 0;
    }
    const station = nearestStation(state);
    if (station === null || distance(ship.x, ship.y, station.x, station.y) > STATION.dockRange) return 0;
    const parts = [];
    if (state.samples > 0) {
      const earned = state.samples * STATION.samplePrice;
      state.credits += earned;
      state.score += state.samples * SCORE.sampleSold;
      parts.push(`sold ${state.samples} samples (+${earned} cr)`);
      state.samples = 0;
    }
    const fuelMissing = FUEL.capacity - state.fuel;
    if (fuelMissing > 0.5) {
      if (station.home) {
        state.fuel = FUEL.capacity;
        parts.push('refuelled free');
      } else {
        const affordable = Math.floor(state.credits / STATION.fuelPrice);
        const added = Math.min(fuelMissing, affordable);
        if (added > 0) {
          state.fuel += added;
          state.credits -= Math.round(added * STATION.fuelPrice);
          parts.push(`refuelled +${Math.round(added)}`);
        }
      }
    }
    const hullMissing = HULL.capacity - state.hull;
    if (hullMissing > 0.5) {
      if (station.home) {
        state.hull = HULL.capacity;
        parts.push('hull repaired free');
      } else {
        const affordable = Math.floor(state.credits / STATION.repairPrice);
        const fixed = Math.min(hullMissing, affordable);
        if (fixed > 0) {
          state.hull += fixed;
          state.credits -= Math.round(fixed * STATION.repairPrice);
          parts.push(`repaired +${Math.round(fixed)} hull`);
        }
      }
    }
    state.docked = station.id;
    state.course = null;
    addLog(`Docked at ${station.name}${parts.length > 0 ? ` — ${parts.join(', ')}` : ''}.`, 'dock');
    showMessage(`Docked at ${station.name}`, 2);
    return EVENT_DOCKED;
  }

  /** The silent derelict: drift close and the salvage is yours, once. */
  function checkDerelict() {
    if (map.derelict.found) return 0;
    if (distance(ship.x, ship.y, map.derelict.x, map.derelict.y) > DERELICT_RANGE) return 0;
    map.derelict.found = true;
    state.credits += 150;
    state.score += SCORE.derelictBonus;
    addLog('Salvaged a silent derelict freighter — +150 credits of old cargo.', 'find');
    showMessage('Derelict salvaged! +150 cr', 2.4);
    return EVENT_DERELICT;
  }

  /**
   * One fixed step. `input` is { turn: -1..1, thrust, brake, action } where action is the
   * survey/dock button, true only on the step it was pressed. Any manual steering cancels a
   * plotted course. Returns EVENT_* flags for what happened.
   */
  function step(dt, input) {
    if (state.over !== null) return 0;
    let events = 0;
    state.time += dt;
    if (state.invulnerable > 0) state.invulnerable = Math.max(0, state.invulnerable - dt);

    let controls = input;
    if (input.turn !== 0 || input.thrust || input.brake) {
      state.course = null;
      state.docked = null;
    } else if (state.course !== null) {
      controls = { ...courseInput(), action: input.action };
    }

    ship.angle = wrapAngle(ship.angle + controls.turn * SHIP.turnRate * dt);
    ship.thrusting = false;
    if (controls.thrust && state.fuel > 0) {
      ship.vx += Math.cos(ship.angle) * SHIP.thrust * dt;
      ship.vy += Math.sin(ship.angle) * SHIP.thrust * dt;
      state.fuel = Math.max(0, state.fuel - FUEL.burnPerSecond * dt);
      ship.thrusting = true;
      state.docked = null;
    }
    if (controls.brake && state.fuel > 0) {
      const speed = Math.sqrt(ship.vx * ship.vx + ship.vy * ship.vy);
      if (speed > 0) {
        const slowed = Math.max(0, speed - SHIP.brake * dt);
        ship.vx = (ship.vx / speed) * slowed;
        ship.vy = (ship.vy / speed) * slowed;
        state.fuel = Math.max(0, state.fuel - FUEL.brakeBurnPerSecond * dt);
      }
    }

    applyGravity(dt);
    const dragFactor = Math.max(0, 1 - SHIP.drag * dt);
    ship.vx *= dragFactor;
    ship.vy *= dragFactor;
    const speedNow = Math.sqrt(ship.vx * ship.vx + ship.vy * ship.vy);
    const speedCap = SHIP.maxSpeed * 1.2;
    if (speedNow > speedCap) {
      ship.vx = (ship.vx / speedNow) * speedCap;
      ship.vy = (ship.vy / speedNow) * speedCap;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    if (ship.x < SHIP.radius) { ship.x = SHIP.radius; ship.vx = Math.abs(ship.vx) * 0.4; }
    if (ship.x > WORLD.width - SHIP.radius) { ship.x = WORLD.width - SHIP.radius; ship.vx = -Math.abs(ship.vx) * 0.4; }
    if (ship.y < SHIP.radius) { ship.y = SHIP.radius; ship.vy = Math.abs(ship.vy) * 0.4; }
    if (ship.y > WORLD.height - SHIP.radius) { ship.y = WORLD.height - SHIP.radius; ship.vy = -Math.abs(ship.vy) * 0.4; }

    events |= collideAsteroids();
    applyRadiation(dt);
    events |= checkDerelict();

    if (input.action) {
      events |= tryDock();
      if (!(events & EVENT_DOCKED) && state.scanning === null) events |= tryStartScan();
    }
    events |= advanceScan(dt);

    const speed = Math.sqrt(ship.vx * ship.vx + ship.vy * ship.vy);
    if (state.fuel <= 0 && speed < 8 && state.docked === null) {
      state.strandedTimer += dt;
      if (state.strandedTimer >= FUEL.strandedGrace) {
        state.over = 'stranded';
        addLog('Fuel exhausted. The Meridian drifts, waiting for a tow.', 'warn');
        events |= EVENT_OVER;
      }
    } else {
      state.strandedTimer = 0;
    }
    if (state.hull <= 0 && state.over === null) {
      state.over = 'hull';
      addLog('Hull breach — the survey ends here.', 'warn');
      events |= EVENT_OVER;
    }
    return events;
  }

  reset();
  return { state, reset, step, setCourse, clearCourse };
}
