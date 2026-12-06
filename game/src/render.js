// Drawing only: the world's state and the current screen in, pixels out. A 1280x720 window
// follows the ship across the 3200x1800 sector; the window is scaled to fit the browser and
// centred, the margin filled with the backdrop colour. Planets, stations, the ship, the HUD
// resource bars, the discovery log and the sector minimap are all drawn with canvas shapes and
// text — no images, nothing loaded.
import { FONT, PALETTE, SHIP, SHIP_NAME, STATION, SURVEY, VIEW, WORLD } from './config.js';
import { nearestStation, nearestUncharted } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const LOG_PANEL = { x: 906, y: 78, width: 354, height: 356 };
const MINIMAP = { x: 20, y: 566, width: 224, height: 126 };
const NEBULA_COLORS = ['#233a7d', '#3a2a6e', '#173f5e', '#4a2a52'];

/** A tiny deterministic hash, so each asteroid's outline is stable frame to frame. */
function hash01(n) {
  let x = (n * 2654435761) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 0x5bd1e995) >>> 0;
  x ^= x >>> 15;
  return x / 4294967296;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const camera = { x: 0, y: 0 };
  const rockShapes = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / VIEW.width, height / VIEW.height);
    view.x = (width - VIEW.width * view.scale) / 2;
    view.y = (height - VIEW.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, bold = false) {
    const key = `${bold ? 'b' : ''}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${bold ? '700 ' : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  /** Where the camera sits this frame: on the ship, eased aside on the title screen. */
  function updateCamera(state, screen) {
    let focusX = state.ship.x;
    let focusY = state.ship.y;
    if (screen === SCREEN_TITLE) {
      focusX += 430;
      focusY += 150;
    } else if (screen === SCREEN_OVER) {
      focusX += 480;
      focusY += 170;
    }
    camera.x = clamp(focusX - VIEW.width / 2, 0, WORLD.width - VIEW.width);
    camera.y = clamp(focusY - VIEW.height / 2, 0, WORLD.height - VIEW.height);
  }

  function toScreenX(worldX) {
    return worldX - camera.x;
  }

  function toScreenY(worldY) {
    return worldY - camera.y;
  }

  function onScreen(x, y, margin) {
    return x > -margin && x < VIEW.width + margin && y > -margin && y < VIEW.height + margin;
  }

  /** Convert a pointer position (CSS pixels on the canvas) to world coordinates. */
  function screenToWorld(cssX, cssY) {
    const rect = canvas.getBoundingClientRect();
    const deviceX = (cssX / rect.width) * canvas.width;
    const deviceY = (cssY / rect.height) * canvas.height;
    return {
      x: (deviceX - view.x) / view.scale + camera.x,
      y: (deviceY - view.y) / view.scale + camera.y,
    };
  }

  function drawBackdrop(state) {
    context.fillStyle = PALETTE.space;
    context.fillRect(0, 0, VIEW.width, VIEW.height);
    for (const nebula of state.map.nebulae) {
      const x = toScreenX(nebula.x);
      const y = toScreenY(nebula.y);
      if (!onScreen(x, y, nebula.radius)) continue;
      const gradient = context.createRadialGradient(x, y, 0, x, y, nebula.radius);
      gradient.addColorStop(0, NEBULA_COLORS[nebula.hue]);
      gradient.addColorStop(1, 'rgba(10,15,34,0)');
      context.globalAlpha = 0.5;
      context.fillStyle = gradient;
      context.beginPath();
      context.arc(x, y, nebula.radius, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
    }
    for (const star of state.map.stars) {
      let x;
      let y;
      if (star.far) {
        x = ((star.x - camera.x * 0.5) % VIEW.width + VIEW.width) % VIEW.width;
        y = ((star.y - camera.y * 0.5) % VIEW.height + VIEW.height) % VIEW.height;
      } else {
        x = toScreenX(star.x);
        y = toScreenY(star.y);
        if (!onScreen(x, y, 4)) continue;
      }
      const twinkle = 0.55 + 0.45 * Math.sin(state.time * 2 + star.twinkle);
      context.globalAlpha = twinkle;
      context.fillStyle = PALETTE.star;
      context.beginPath();
      context.arc(x, y, star.radius, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawAnomalies(state) {
    for (const anomaly of state.map.anomalies) {
      const x = toScreenX(anomaly.x);
      const y = toScreenY(anomaly.y);
      if (!onScreen(x, y, anomaly.radius + 40)) continue;
      for (let ring = 0; ring < 3; ring += 1) {
        const pulse = 0.5 + 0.5 * Math.sin(state.time * 1.6 + ring * 1.1);
        context.strokeStyle = PALETTE.anomaly;
        context.globalAlpha = 0.16 + 0.2 * pulse;
        context.lineWidth = 3;
        context.beginPath();
        context.arc(x, y, anomaly.radius * (0.45 + ring * 0.27), 0, Math.PI * 2);
        context.stroke();
      }
      context.globalAlpha = 1;
      context.fillStyle = PALETTE.anomaly;
      context.beginPath();
      context.arc(x, y, 6, 0, Math.PI * 2);
      context.fill();
      const dx = state.ship.x - anomaly.x;
      const dy = state.ship.y - anomaly.y;
      if (dx * dx + dy * dy < 520 * 520) {
        context.textBaseline = 'alphabetic';
        text('Radiation anomaly', x, y - anomaly.radius - 10, 14, PALETTE.anomaly, 'center');
      }
    }
  }

  function drawDerelict(state) {
    const derelict = state.map.derelict;
    const x = toScreenX(derelict.x);
    const y = toScreenY(derelict.y);
    if (!onScreen(x, y, 90)) return;
    context.save();
    context.translate(x, y);
    context.rotate(0.7);
    context.fillStyle = derelict.found ? '#6e6350' : PALETTE.derelict;
    context.fillRect(-34, -9, 52, 18);
    context.fillRect(22, -6, 14, 12);
    context.fillStyle = '#574e3d';
    context.fillRect(-30, -5, 10, 10);
    context.fillRect(-12, -5, 10, 10);
    context.restore();
    const dx = state.ship.x - derelict.x;
    const dy = state.ship.y - derelict.y;
    if (!derelict.found && dx * dx + dy * dy < 460 * 460) {
      context.textBaseline = 'alphabetic';
      text('Silent derelict', x, y - 34, 14, PALETTE.derelict, 'center');
    }
  }

  function rockOutline(rock) {
    let points = rockShapes.get(rock);
    if (points === undefined) {
      points = [];
      const count = 9;
      for (let index = 0; index < count; index += 1) {
        const angle = (index / count) * Math.PI * 2;
        const radius = rock.radius * (0.72 + hash01(rock.shape + index * 131) * 0.45);
        points.push({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius });
      }
      rockShapes.set(rock, points);
    }
    return points;
  }

  function drawAsteroids(state) {
    for (const rock of state.map.asteroids) {
      const x = toScreenX(rock.x);
      const y = toScreenY(rock.y);
      if (!onScreen(x, y, rock.radius + 10)) continue;
      const points = rockOutline(rock);
      context.save();
      context.translate(x, y);
      context.rotate(state.time * rock.spin);
      context.beginPath();
      context.moveTo(points[0].x, points[0].y);
      for (let index = 1; index < points.length; index += 1) context.lineTo(points[index].x, points[index].y);
      context.closePath();
      context.fillStyle = PALETTE.asteroidDark;
      context.fill();
      context.strokeStyle = PALETTE.asteroid;
      context.lineWidth = 1.5;
      context.stroke();
      context.restore();
    }
  }

  function drawPlanet(state, system) {
    const x = toScreenX(system.x);
    const y = toScreenY(system.y);
    if (!onScreen(x, y, system.radius + 90)) return;
    const type = system.type;
    if (type.kind === 'gas') {
      context.strokeStyle = type.colorA;
      context.globalAlpha = 0.55;
      context.lineWidth = 5;
      context.beginPath();
      context.ellipse(x, y, system.radius * 1.55, system.radius * 0.42, -0.25, 0, Math.PI * 2);
      context.stroke();
      context.globalAlpha = 1;
    }
    const gradient = context.createRadialGradient(
      x - system.radius * 0.4, y - system.radius * 0.4, system.radius * 0.15,
      x, y, system.radius,
    );
    gradient.addColorStop(0, type.colorA);
    gradient.addColorStop(1, type.colorB);
    context.fillStyle = gradient;
    context.beginPath();
    context.arc(x, y, system.radius, 0, Math.PI * 2);
    context.fill();
    if (type.kind === 'gas') {
      context.save();
      context.beginPath();
      context.arc(x, y, system.radius, 0, Math.PI * 2);
      context.clip();
      context.globalAlpha = 0.35;
      context.fillStyle = type.colorB;
      for (let band = -2; band <= 2; band += 1) {
        context.fillRect(x - system.radius, y + band * system.radius * 0.34 - 4, system.radius * 2, 8);
      }
      context.restore();
      context.globalAlpha = 1;
    }
    context.textBaseline = 'alphabetic';
    text(system.name, x, y - system.radius - 22, 17, PALETTE.text, 'center', true);
    text(system.charted ? `${type.label} · CHARTED` : type.label, x, y - system.radius - 4, 13,
      system.charted ? PALETTE.good : PALETTE.muted, 'center');
    if (!system.charted) {
      const pulse = 0.5 + 0.5 * Math.sin(state.time * 2.2);
      context.strokeStyle = PALETTE.scan;
      context.globalAlpha = 0.35 + 0.4 * pulse;
      context.lineWidth = 2;
      context.setLineDash([8, 7]);
      context.beginPath();
      context.arc(x, y, system.radius + SURVEY.range * 0.55, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
      context.globalAlpha = 1;
    }
    if (system.scanProgress > 0 && !system.charted) {
      context.strokeStyle = PALETTE.scan;
      context.lineWidth = 5;
      context.beginPath();
      context.arc(x, y, system.radius + 14, -Math.PI / 2, -Math.PI / 2 + system.scanProgress * Math.PI * 2);
      context.stroke();
      text(`SURVEY ${Math.round(system.scanProgress * 100)}%`, x, y + system.radius + 30, 16, PALETTE.scan, 'center', true);
    }
    if (system.charted) {
      text('✓', x, y + 8, 26, PALETTE.good, 'center', true);
    }
  }

  function drawStation(state, station) {
    const x = toScreenX(station.x);
    const y = toScreenY(station.y);
    if (!onScreen(x, y, 130)) return;
    const dx = state.ship.x - station.x;
    const dy = state.ship.y - station.y;
    if (dx * dx + dy * dy < 420 * 420) {
      context.strokeStyle = PALETTE.station;
      context.globalAlpha = 0.3;
      context.lineWidth = 1.5;
      context.setLineDash([6, 8]);
      context.beginPath();
      context.arc(x, y, STATION.dockRange, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
      context.globalAlpha = 1;
    }
    context.save();
    context.translate(x, y);
    context.fillStyle = '#2a4a7a';
    context.fillRect(-52, -6, 30, 12);
    context.fillRect(22, -6, 30, 12);
    context.fillStyle = PALETTE.station;
    context.fillRect(-24, -3, 48, 6);
    context.beginPath();
    context.arc(0, 0, 13, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.arc(0, 0, 6, 0, Math.PI * 2);
    context.fill();
    if (Math.sin(state.time * 3) > 0) {
      context.fillStyle = PALETTE.stationLight;
      context.beginPath();
      context.arc(0, -16, 3.5, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
    context.textBaseline = 'alphabetic';
    text(station.name, x, y + 38, 15, PALETTE.station, 'center', true);
    if (state.docked === station.id) text('DOCKED', x, y + 56, 13, PALETTE.good, 'center', true);
  }

  function drawCourse(state) {
    if (state.course === null) return;
    const fromX = toScreenX(state.ship.x);
    const fromY = toScreenY(state.ship.y);
    const toX = toScreenX(state.course.x);
    const toY = toScreenY(state.course.y);
    context.strokeStyle = PALETTE.course;
    context.globalAlpha = 0.65;
    context.lineWidth = 2;
    context.setLineDash([10, 9]);
    context.beginPath();
    context.moveTo(fromX, fromY);
    context.lineTo(toX, toY);
    context.stroke();
    context.setLineDash([]);
    context.globalAlpha = 1;
    context.beginPath();
    context.moveTo(toX - 9, toY - 9);
    context.lineTo(toX + 9, toY + 9);
    context.moveTo(toX + 9, toY - 9);
    context.lineTo(toX - 9, toY + 9);
    context.stroke();
  }

  function drawShip(state) {
    const ship = state.ship;
    const x = toScreenX(ship.x);
    const y = toScreenY(ship.y);
    if (state.scanning !== null) {
      const system = state.map.systems[state.scanning.systemId];
      context.strokeStyle = PALETTE.scan;
      context.globalAlpha = 0.5;
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(toScreenX(system.x), toScreenY(system.y));
      context.stroke();
      context.globalAlpha = 1;
    }
    if (ship.invulnerable > 0 && Math.floor(ship.invulnerable * 10) % 2 === 0) return;
    context.save();
    context.translate(x, y);
    context.rotate(ship.angle);
    if (ship.thrusting) {
      const flicker = 16 + 6 * Math.sin(state.time * 40);
      context.fillStyle = PALETTE.flame;
      context.beginPath();
      context.moveTo(-13, -5);
      context.lineTo(-13 - flicker, 0);
      context.lineTo(-13, 5);
      context.closePath();
      context.fill();
    }
    context.fillStyle = PALETTE.ship;
    context.beginPath();
    context.moveTo(20, 0);
    context.lineTo(-6, 6);
    context.lineTo(-13, 13);
    context.lineTo(-10, 0);
    context.lineTo(-13, -13);
    context.lineTo(-6, -6);
    context.closePath();
    context.fill();
    context.fillStyle = PALETTE.shipTrim;
    context.beginPath();
    context.arc(4, 0, 4.5, 0, Math.PI * 2);
    context.fill();
    context.restore();
    context.textBaseline = 'alphabetic';
    text(SHIP_NAME, x, y - SHIP.radius - 12, 13, PALETTE.ship, 'center', true);
  }

  /** An arrow at the window's edge toward the nearest uncharted system, with its name and range. */
  function drawTargetArrow(state) {
    const target = nearestUncharted(state);
    if (target === null) return;
    const x = toScreenX(target.x);
    const y = toScreenY(target.y);
    if (onScreen(x, y, 30)) return;
    const shipX = toScreenX(state.ship.x);
    const shipY = toScreenY(state.ship.y);
    const angle = Math.atan2(y - shipY, x - shipX);
    const edgeX = clamp(shipX + Math.cos(angle) * 520, 70, VIEW.width - 70);
    const edgeY = clamp(shipY + Math.sin(angle) * 520, 110, VIEW.height - 90);
    const range = Math.round(Math.hypot(target.x - state.ship.x, target.y - state.ship.y));
    context.save();
    context.translate(edgeX, edgeY);
    context.rotate(angle);
    context.fillStyle = PALETTE.scan;
    context.beginPath();
    context.moveTo(16, 0);
    context.lineTo(-10, -8);
    context.lineTo(-10, 8);
    context.closePath();
    context.fill();
    context.restore();
    context.textBaseline = 'alphabetic';
    text(`${target.name} · ${range}`, edgeX, edgeY + 30, 14, PALETTE.scan, 'center', true);
  }

  function drawBar(x, y, width, height, fraction, color, label, valueText) {
    context.fillStyle = 'rgba(16,24,48,0.85)';
    context.fillRect(x - 4, y - 4, width + 8, height + 8);
    context.fillStyle = '#26304d';
    context.fillRect(x, y, width, height);
    context.fillStyle = color;
    context.fillRect(x, y, width * clamp(fraction, 0, 1), height);
    context.textBaseline = 'alphabetic';
    text(label, x, y - 8, 13, PALETTE.muted, 'left', true);
    text(valueText, x + width, y - 8, 15, PALETTE.text, 'right', true);
  }

  function wrapLines(value, maxWidth, size) {
    const key = `${size}`;
    if (!fonts.has(key)) fonts.set(key, `${size}px ${FONT}`);
    context.font = fonts.get(key);
    const words = value.split(' ');
    const lines = [];
    let line = '';
    for (const word of words) {
      const trial = line === '' ? word : `${line} ${word}`;
      if (context.measureText(trial).width > maxWidth && line !== '') {
        lines.push(line);
        line = word;
      } else {
        line = trial;
      }
    }
    if (line !== '') lines.push(line);
    return lines;
  }

  function drawLogPanel(state) {
    context.fillStyle = 'rgba(10,16,34,0.82)';
    context.fillRect(LOG_PANEL.x, LOG_PANEL.y, LOG_PANEL.width, LOG_PANEL.height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1.5;
    context.strokeRect(LOG_PANEL.x, LOG_PANEL.y, LOG_PANEL.width, LOG_PANEL.height);
    context.textBaseline = 'alphabetic';
    text('DISCOVERY LOG', LOG_PANEL.x + 14, LOG_PANEL.y + 28, 16, PALETTE.text, 'left', true);
    text(`${state.charted}/${state.map.systems.length} charted`, LOG_PANEL.x + LOG_PANEL.width - 14, LOG_PANEL.y + 28, 14, PALETTE.scan, 'right', true);
    const colors = { chart: PALETTE.good, dock: PALETTE.station, warn: PALETTE.bad, find: PALETTE.ship, info: PALETTE.muted };
    const rendered = [];
    for (const entry of state.log) {
      for (const line of wrapLines(entry.text, LOG_PANEL.width - 28, 14)) {
        rendered.push({ line, color: colors[entry.kind] ?? PALETTE.text });
      }
    }
    const lineHeight = 19;
    const maxLines = Math.floor((LOG_PANEL.height - 48) / lineHeight);
    const visible = rendered.slice(-maxLines);
    for (let index = 0; index < visible.length; index += 1) {
      text(visible[index].line, LOG_PANEL.x + 14, LOG_PANEL.y + 54 + index * lineHeight, 14, visible[index].color, 'left');
    }
  }

  function drawMinimap(state) {
    context.fillStyle = 'rgba(10,16,34,0.82)';
    context.fillRect(MINIMAP.x, MINIMAP.y, MINIMAP.width, MINIMAP.height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1.5;
    context.strokeRect(MINIMAP.x, MINIMAP.y, MINIMAP.width, MINIMAP.height);
    const scaleX = MINIMAP.width / WORLD.width;
    const scaleY = MINIMAP.height / WORLD.height;
    for (const anomaly of state.map.anomalies) {
      context.fillStyle = PALETTE.anomaly;
      context.globalAlpha = 0.6;
      context.beginPath();
      context.arc(MINIMAP.x + anomaly.x * scaleX, MINIMAP.y + anomaly.y * scaleY, 4, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
    }
    for (const system of state.map.systems) {
      context.fillStyle = system.charted ? PALETTE.good : system.type.colorA;
      context.beginPath();
      context.arc(MINIMAP.x + system.x * scaleX, MINIMAP.y + system.y * scaleY, system.charted ? 3.5 : 4.5, 0, Math.PI * 2);
      context.fill();
    }
    for (const station of state.map.stations) {
      context.fillStyle = PALETTE.station;
      context.fillRect(MINIMAP.x + station.x * scaleX - 3, MINIMAP.y + station.y * scaleY - 3, 6, 6);
    }
    if (!state.map.derelict.found) {
      context.fillStyle = PALETTE.derelict;
      context.fillRect(MINIMAP.x + state.map.derelict.x * scaleX - 2.5, MINIMAP.y + state.map.derelict.y * scaleY - 2.5, 5, 5);
    }
    context.strokeStyle = PALETTE.muted;
    context.globalAlpha = 0.6;
    context.strokeRect(MINIMAP.x + camera.x * scaleX, MINIMAP.y + camera.y * scaleY, VIEW.width * scaleX, VIEW.height * scaleY);
    context.globalAlpha = 1;
    context.fillStyle = PALETTE.ship;
    context.beginPath();
    context.arc(MINIMAP.x + state.ship.x * scaleX, MINIMAP.y + state.ship.y * scaleY, 3.5, 0, Math.PI * 2);
    context.fill();
    context.textBaseline = 'alphabetic';
    text('SECTOR MAP', MINIMAP.x + 4, MINIMAP.y - 6, 12, PALETTE.muted, 'left', true);
  }

  function drawHud(state) {
    drawBar(24, 30, 230, 15, state.fuel / 100, state.fuel < 25 ? PALETTE.bad : PALETTE.fuel, 'FUEL', `${Math.round(state.fuel)}`);
    drawBar(24, 66, 230, 15, state.hull / 100, state.hull < 30 ? PALETTE.bad : PALETTE.hull, 'HULL', `${Math.round(state.hull)}`);
    context.textBaseline = 'alphabetic';
    text(`CHARTED ${state.charted}/${state.map.systems.length}`, VIEW.width / 2, 40, 26, PALETTE.text, 'center', true);
    text(`Score ${state.score}`, VIEW.width / 2, 68, 18, PALETTE.muted, 'center');
    text(`Samples ${state.samples}`, VIEW.width - 24, 34, 20, PALETTE.ship, 'right', true);
    text(`Credits ${state.credits}`, VIEW.width - 24, 60, 20, PALETTE.text, 'right', true);
    const station = nearestStation(state);
    if (station !== null && state.fuel < 30) {
      const range = Math.round(Math.hypot(station.x - state.ship.x, station.y - state.ship.y));
      text(`Low fuel — ${station.name} is ${range} away`, VIEW.width / 2, 96, 16, PALETTE.warn, 'center', true);
    }
    if (state.message !== '' && state.time < state.messageUntil) {
      text(state.message, VIEW.width / 2, 150, 30, PALETTE.ship, 'center', true);
    }
    text('←→ steer · ↑ thrust · ↓ brake · click: plot course · Space/E: survey or dock · P: pause',
      VIEW.width / 2, VIEW.height - 14, 14, PALETTE.muted, 'center');
  }

  function drawPanel(title, lines, prompt, titleColor) {
    // Centred a little left of middle so the panel never covers the discovery log.
    const width = 580;
    const centreX = 600;
    const lineHeight = 30;
    const height = 118 + lines.length * lineHeight + 56;
    const x = centreX - width / 2;
    const y = (VIEW.height - height) / 2;
    context.fillStyle = 'rgba(13,20,42,0.92)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    context.textBaseline = 'alphabetic';
    text(title, centreX, y + 66, 42, titleColor, 'center', true);
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], centreX, y + 118 + index * lineHeight, 18, PALETTE.muted, 'center');
    }
    text(prompt, centreX, y + height - 30, 21, PALETTE.ship, 'center', true);
  }

  function drawTitlePanel(state, best) {
    drawPanel('STAR CARTOGRAPHER', [
      `Pilot the survey ship ${SHIP_NAME} from Kestrel Dock.`,
      `Chart all ${state.map.systems.length} star systems: fly to each planet,`,
      'slow down inside its survey ring and hold a scan.',
      'Thrust burns fuel — dock at stations to refuel, repair',
      'and sell the samples you collect. Mind the asteroids,',
      'the radiation anomalies and the gas giants’ pull.',
      '',
      `Best score: ${best}`,
    ], 'Press Space or click to launch', PALETTE.ship);
  }

  function drawOverPanel(state, best) {
    const won = state.over === 'win';
    const reason = state.over === 'hull'
      ? 'The hull gave out among the asteroids.'
      : state.over === 'stranded'
        ? 'Out of fuel, the Meridian drifts in the dark.'
        : 'Every system in the sector is charted.';
    drawPanel(won ? 'SURVEY COMPLETE!' : 'SURVEY LOST', [
      reason,
      '',
      `Systems charted: ${state.charted}/${state.map.systems.length}`,
      `Score: ${state.score}`,
      `Best score: ${best}`,
    ], 'Press Space or click to fly again', won ? PALETTE.good : PALETTE.bad);
  }

  /** Paint one frame: the sector, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    updateCamera(state, screen);
    drawBackdrop(state);
    drawAnomalies(state);
    drawDerelict(state);
    drawAsteroids(state);
    for (const system of state.map.systems) drawPlanet(state, system);
    for (const station of state.map.stations) drawStation(state, station);
    drawCourse(state);
    drawShip(state);
    if (screen === SCREEN_TITLE) {
      drawHud(state);
      drawLogPanel(state);
      drawMinimap(state);
      drawTitlePanel(state, best);
      return;
    }
    drawTargetArrow(state);
    drawHud(state);
    drawLogPanel(state);
    drawMinimap(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The sector waits for you.'], 'Press P to resume', PALETTE.text);
    } else if (screen === SCREEN_OVER) {
      drawOverPanel(state, best);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, screenToWorld };
}
