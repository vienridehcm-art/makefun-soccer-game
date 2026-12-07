// Keyboard and pointer input. Held keys give a steering vector and a sprint flag; one-shot
// presses (pass, shoot press/release, start, pause) are queued as bit flags and taken once by
// the loop, so a press between two frames is never lost and never counted twice. A pointer
// press on the pitch is a pass towards that spot.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_PASS = 4;
export const ACTION_SHOOT_PRESS = 8;
export const ACTION_SHOOT_RELEASE = 16;
export const ACTION_CLICK_PASS = 32;
export const ACTION_CUP = 64;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Enter', 'Space']);
const PASS = new Set(['Space', 'KeyX']);
const SHOOT = new Set(['ShiftLeft', 'ShiftRight', 'KeyZ']);
const SPRINT = new Set(['KeyC']);
const PAUSE = new Set(['KeyP', 'Escape']);

export function createInput(target) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let sprint = false;
  let shootHeld = false;
  let actions = 0;
  let clickX = 0;
  let clickY = 0;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (SPRINT.has(event.code)) {
      // C sprints in play and opens the Harbour Cup on the title screen.
      sprint = true;
      if (!event.repeat) actions |= ACTION_CUP;
    } else if (PASS.has(event.code)) {
      // Space is checked before CONFIRM: it passes in play and starts the match on a
      // panel screen (main treats a pass press there as a confirm).
      if (!event.repeat) actions |= ACTION_PASS;
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (SHOOT.has(event.code)) {
      if (!event.repeat) {
        shootHeld = true;
        actions |= ACTION_SHOOT_PRESS;
      }
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (SPRINT.has(event.code)) sprint = false;
    else if (SHOOT.has(event.code)) {
      shootHeld = false;
      actions |= ACTION_SHOOT_RELEASE;
    }
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    left = false;
    right = false;
    sprint = false;
    shootHeld = false;
  });
  target.addEventListener('pointerdown', (event) => {
    const rect = target.getBoundingClientRect();
    clickX = event.clientX - rect.left;
    clickY = event.clientY - rect.top;
    actions |= ACTION_CLICK_PASS;
  });

  return {
    /** Normalised steering vector, {x, y}, each in -1..1. */
    vector() {
      const x = (right ? 1 : 0) - (left ? 1 : 0);
      const y = (down ? 1 : 0) - (up ? 1 : 0);
      if (x === 0 && y === 0) return { x: 0, y: 0 };
      const length = Math.hypot(x, y);
      return { x: x / length, y: y / length };
    },
    sprinting() {
      return sprint;
    },
    shootIsHeld() {
      return shootHeld;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The last pointer press, in canvas CSS pixels (the caller scales to the pitch). */
    clickPoint() {
      return { x: clickX, y: clickY };
    },
  };
}
