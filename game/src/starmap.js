// The star map: nine systems to chart, three stations to dock at, asteroid fields, radiation
// anomalies and one silent derelict, all placed by the seeded generator so a seed always builds
// the same sector. Names are assembled from syllables; nothing here knows about screens or input.
import { SYSTEM_COUNT, WORLD } from './config.js';
import { intRange, pick, range } from './random.js';

/** Planet kinds: how they look, what a survey finds there, and what the find is worth. */
export const PLANET_TYPES = [
  { kind: 'rocky', label: 'Rocky world', colorA: '#c98a5a', colorB: '#7a4a2b', samples: [1, 2], value: 60,
    findings: ['Iron-rich canyons', 'A buried riverbed', 'Basalt columns'] },
  { kind: 'ocean', label: 'Ocean world', colorA: '#4fa8e0', colorB: '#1d4e89', samples: [2, 3], value: 90,
    findings: ['Glowing plankton seas', 'A drowned mountain range', 'Warm polar currents'] },
  { kind: 'desert', label: 'Desert world', colorA: '#e8c97a', colorB: '#a67c3a', samples: [1, 2], value: 55,
    findings: ['Glass dunes', 'A dry seabed of shells', 'Wind-carved arches'] },
  { kind: 'ice', label: 'Ice world', colorA: '#cfe9f7', colorB: '#7fb2d9', samples: [2, 2], value: 80,
    findings: ['Cryovolcano plumes', 'A lake under the ice', 'Blue crevasse fields'] },
  { kind: 'jungle', label: 'Jungle world', colorA: '#5ec46a', colorB: '#1f6b3a', samples: [2, 3], value: 95,
    findings: ['Canopy seas of green', 'Singing reed marshes', 'Giant fern forests'] },
  { kind: 'gas', label: 'Gas giant', colorA: '#e0a86a', colorB: '#9a5f8f', samples: [1, 1], value: 110,
    findings: ['A storm older than records', 'Ring shepherd moons', 'Ammonia cloud bands'] },
  { kind: 'volcanic', label: 'Volcanic world', colorA: '#e0684a', colorB: '#6e2418', samples: [2, 3], value: 100,
    findings: ['Lava tube networks', 'Sulfur geysers', 'A fresh obsidian plain'] },
  { kind: 'crystal', label: 'Crystal world', colorA: '#b48ae0', colorB: '#5a3a8a', samples: [3, 3], value: 130,
    findings: ['Crystal caverns', 'A singing crystal reef', 'Prism dunes'] },
];

const NAME_HEADS = ['Vel', 'Tor', 'Ash', 'Kel', 'Mor', 'Zar', 'Il', 'Ost', 'Ren', 'Cal', 'Dra', 'Fen', 'Gol', 'Hes', 'Ith', 'Kor', 'Lum', 'Ner', 'Ora', 'Pel'];
const NAME_TAILS = ['ara', 'ion', 'ek', 'ora', 'is', 'um', 'ath', 'or', 'ea', 'on', 'ia', 'us', 'et', 'an', 'il', 'os'];
const NUMERALS = ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];

const STATION_NAMES = ['Tern Outpost', 'Halo Relay', 'Bramble Station'];

/** A planet name like "Velara IV", assembled from the seeded syllables. */
function planetName(random, used) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const name = `${pick(random, NAME_HEADS)}${pick(random, NAME_TAILS)} ${pick(random, NUMERALS)}`;
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  const fallback = `Survey ${used.size + 1}`;
  used.add(fallback);
  return fallback;
}

/** A point inside the sector, kept `margin` away from the edges and `clearOf` the points given. */
function placePoint(random, margin, clearOf, minGap) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const x = range(random, margin, WORLD.width - margin);
    const y = range(random, margin, WORLD.height - margin);
    let clear = true;
    for (const other of clearOf) {
      const dx = x - other.x;
      const dy = y - other.y;
      if (dx * dx + dy * dy < minGap * minGap) {
        clear = false;
        break;
      }
    }
    if (clear) return { x, y };
  }
  return { x: WORLD.width / 2, y: WORLD.height / 2 };
}

/**
 * Build the whole sector from the seeded generator. Kestrel Dock sits near the middle; the nine
 * systems spread around it, farther ones worth more. Two outposts, asteroid clusters, radiation
 * anomalies, a derelict, and the background stars and nebulae all come from the same seed.
 */
export function generateStarMap(random) {
  const home = { x: WORLD.width / 2, y: WORLD.height / 2 };
  const placed = [home];
  const usedNames = new Set();
  const systems = [];
  const kinds = [...PLANET_TYPES];
  for (let index = 0; index < SYSTEM_COUNT; index += 1) {
    const point = placePoint(random, 240, placed, 430);
    placed.push(point);
    const type = kinds.splice(Math.floor(random() * kinds.length), 1)[0] ?? PLANET_TYPES[index % PLANET_TYPES.length];
    const radius = type.kind === 'gas' ? range(random, 58, 74) : range(random, 34, 52);
    systems.push({
      id: index,
      name: planetName(random, usedNames),
      x: point.x,
      y: point.y,
      type,
      radius,
      charted: false,
      scanProgress: 0,
      finding: pick(random, type.findings),
      samples: intRange(random, type.samples[0], type.samples[1]),
    });
  }

  const stations = [{ id: 0, name: 'Kestrel Dock', x: home.x, y: home.y, home: true }];
  for (let index = 0; index < 2; index += 1) {
    const point = placePoint(random, 200, placed, 520);
    placed.push(point);
    stations.push({ id: index + 1, name: STATION_NAMES[index], x: point.x, y: point.y, home: false });
  }

  const asteroids = [];
  for (let cluster = 0; cluster < 7; cluster += 1) {
    const centre = placePoint(random, 140, placed, 260);
    const count = intRange(random, 4, 8);
    for (let rock = 0; rock < count; rock += 1) {
      asteroids.push({
        x: centre.x + range(random, -130, 130),
        y: centre.y + range(random, -130, 130),
        radius: range(random, 12, 30),
        shape: intRange(random, 0, 1000000),
        spin: range(random, -0.4, 0.4),
      });
    }
  }

  const anomalies = [];
  for (let index = 0; index < 2; index += 1) {
    const point = placePoint(random, 220, placed, 420);
    placed.push(point);
    anomalies.push({ x: point.x, y: point.y, radius: range(random, 110, 150) });
  }

  const derelictPoint = placePoint(random, 200, placed, 380);
  const derelict = { x: derelictPoint.x, y: derelictPoint.y, found: false };

  const stars = [];
  for (let index = 0; index < 340; index += 1) {
    stars.push({
      x: range(random, 0, WORLD.width),
      y: range(random, 0, WORLD.height),
      radius: range(random, 0.6, 2.2),
      twinkle: range(random, 0, Math.PI * 2),
      far: random() < 0.55,
    });
  }

  const nebulae = [];
  for (let index = 0; index < 6; index += 1) {
    nebulae.push({
      x: range(random, 0, WORLD.width),
      y: range(random, 0, WORLD.height),
      radius: range(random, 220, 460),
      hue: intRange(random, 0, 3),
    });
  }

  return { home, systems, stations, asteroids, anomalies, derelict, stars, nebulae };
}
