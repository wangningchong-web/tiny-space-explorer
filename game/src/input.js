// Keyboard and pointer input. Held keys give the ship's steering; one-shot presses (survey/dock,
// pause, start) are queued as bit flags and taken once by the loop, so a press between two frames
// is never lost and never counted twice. A pointer click is queued as a point for the loop to
// turn into a plotted course (or a start press on the title screen).

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_USE = 4;

const TURN_LEFT = new Set(['ArrowLeft', 'KeyA']);
const TURN_RIGHT = new Set(['ArrowRight', 'KeyD']);
const THRUST = new Set(['ArrowUp', 'KeyW']);
const BRAKE = new Set(['ArrowDown', 'KeyS']);
const CONFIRM = new Set(['Space', 'Enter']);
const USE = new Set(['Space', 'KeyE']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(target) {
  const held = { left: false, right: false, thrust: false, brake: false };
  let actions = 0;
  let click = null;

  window.addEventListener('keydown', (event) => {
    if (TURN_LEFT.has(event.code)) held.left = true;
    else if (TURN_RIGHT.has(event.code)) held.right = true;
    else if (THRUST.has(event.code)) held.thrust = true;
    else if (BRAKE.has(event.code)) held.brake = true;
    else if (CONFIRM.has(event.code) || USE.has(event.code) || PAUSE.has(event.code)) {
      if (!event.repeat) {
        if (CONFIRM.has(event.code)) actions |= ACTION_CONFIRM;
        if (USE.has(event.code)) actions |= ACTION_USE;
        if (PAUSE.has(event.code)) actions |= ACTION_PAUSE;
      }
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (TURN_LEFT.has(event.code)) held.left = false;
    else if (TURN_RIGHT.has(event.code)) held.right = false;
    else if (THRUST.has(event.code)) held.thrust = false;
    else if (BRAKE.has(event.code)) held.brake = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    held.left = false;
    held.right = false;
    held.thrust = false;
    held.brake = false;
  });
  target.addEventListener('pointerdown', (event) => {
    const rect = target.getBoundingClientRect();
    click = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    actions |= ACTION_CONFIRM;
  });

  return {
    /** The ship controls for one step: turn -1..1, thrust and brake held or not. */
    controls() {
      return {
        turn: (held.right ? 1 : 0) - (held.left ? 1 : 0),
        thrust: held.thrust,
        brake: held.brake,
      };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The last pointer click since the last call, in canvas pixels, or null. */
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
  };
}
