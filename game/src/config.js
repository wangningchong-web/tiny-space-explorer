// Every tuning number and colour in one place. The view is a fixed 1280x720 logical window onto a
// larger star map; the renderer scales the window to the browser, so no rule below depends on the
// screen size.

export const VIEW = { width: 1280, height: 720 };

/** The whole charted sector, in world units. The camera follows the ship inside it. */
export const WORLD = { width: 3200, height: 1800 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** How many star systems the survey must chart to win. */
export const SYSTEM_COUNT = 9;

export const SHIP = {
  radius: 14,
  thrust: 240, // acceleration while the engine burns, units/s^2
  turnRate: 3.4, // radians/s at full rudder
  maxSpeed: 340,
  drag: 0.22, // fraction of velocity shed per second when coasting
  brake: 300, // retro-thrust deceleration, units/s^2
  courseArriveSpeed: 60, // the course autopilot slows to this near its target
};

export const FUEL = {
  capacity: 100,
  burnPerSecond: 3.4, // while thrusting
  brakeBurnPerSecond: 1.2,
  strandedGrace: 2.5, // seconds adrift at near-zero speed with an empty tank before the run ends
};

export const HULL = {
  capacity: 100,
  asteroidHit: 7,
  radiationPerSecond: 4,
  invulnerableAfterHit: 1.2,
};

export const SURVEY = {
  range: 150, // distance from a planet's centre (plus its radius) a scan can run from
  seconds: 4, // a full scan takes this long inside the range
  maxSpeedToScan: 170, // faster than this and the scan cannot hold its lock
  maxSpeedToStart: 110, // the ship must be slower than this to begin a scan or dock
};

export const STATION = {
  dockRange: 120,
  fuelPrice: 0.5, // credits per unit of fuel at an outpost (Kestrel Dock refuels free)
  repairPrice: 0.8, // credits per hull point at an outpost (Kestrel Dock repairs free)
  samplePrice: 25, // credits paid per sample sold, anywhere
};

export const START_CREDITS = 120;

export const SCORE = {
  chartBonus: 150, // per system charted, on top of the planet's own value
  sampleSold: 10,
  derelictBonus: 200,
  winHullPerPoint: 2,
  winFuelPerUnit: 1,
};

export const PALETTE = {
  backdrop: '#05070f',
  space: '#0a0f22',
  nebula: '#1c2a5e',
  star: '#dfe8ff',
  ship: '#ffd166',
  shipTrim: '#f4f6fb',
  flame: '#ff9f43',
  station: '#9fd8ff',
  stationLight: '#7dffb0',
  asteroid: '#8d93a5',
  asteroidDark: '#5d6373',
  anomaly: '#c792ff',
  derelict: '#b8a888',
  panel: '#101830',
  panelEdge: '#2e4470',
  text: '#eef1f8',
  muted: '#93a3c4',
  good: '#7dffb0',
  warn: '#ffb454',
  bad: '#ff6b6b',
  fuel: '#ffb454',
  hull: '#7dd7ff',
  scan: '#7dffb0',
  course: '#ffd166',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'star-cartographer.best';

/** The survey ship's name, shown on the title screen and in the log. */
export const SHIP_NAME = 'Meridian';
