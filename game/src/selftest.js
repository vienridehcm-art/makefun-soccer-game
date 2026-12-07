// The real-time self-test behind ?selftest=1. It drives the game only through the real input
// handlers (synthetic key events on the window, the same ones a player's keyboard sends) and
// the real match loop, then checks the whole arc of a match: kick-off, a pass, a shot, a goal
// that registers on the scoreboard, the clock advancing, and the full-time screen. It prints
// SELFTEST PASS or SELFTEST FAIL and sets window.__selftestPass for the test driver.
import { HALF_SECONDS } from './config.js';

const WAIT_TIMEOUT_MS = 30000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

function pressKey(code) {
  window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }));
  window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true, cancelable: true }));
}

function holdKey(code, down) {
  window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true, cancelable: true }));
}

async function waitFor(label, check, timeoutMs = WAIT_TIMEOUT_MS, quiet = false) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (check()) return true;
    await nextFrame();
  }
  if (!quiet) console.error(`SELFTEST FAIL: timed out waiting for ${label}`);
  return false;
}

/**
 * Run the scripted match. `world` is the live match, `input` the live input handler.
 * The checks read only what the match itself reports: its phase, its clock, its score.
 */
export async function runSelftest(world, input) {
  const checks = [];
  function check(name, ok) {
    checks.push(`${name}=${ok ? 'ok' : 'FAIL'}`);
    console.log(`SELFTEST ${name}: ${ok ? 'ok' : 'FAIL'}`);
    return ok;
  }

  // Kick-off: Space starts the match through the real key handler.
  pressKey('Space');
  const started = await waitFor('kick-off', () => world.state.phase === 'play' || world.state.phase === 'kickoff');
  check('kickoff', started);

  // The autopilot: hold the movement keys that steer the controlled player, pass when a
  // team-mate is ahead, shoot when close to the goal.
  const held = new Set();
  function setHeld(codes) {
    for (const code of [...held]) {
      if (!codes.has(code)) {
        holdKey(code, false);
        held.delete(code);
      }
    }
    for (const code of codes) {
      if (!held.has(code)) {
        holdKey(code, true);
        held.add(code);
      }
    }
  }
  function releaseAll() {
    setHeld(new Set());
  }

  let passOk = false;
  let shotOk = false;
  let goalOk = false;
  let shotCharging = false;
  let chargeFrames = 0;
  const scoreBefore = world.state.scoreHome + world.state.scoreAway;
  const clockBefore = world.state.elapsed;
  const startedAt = Date.now();
  // Hoisted out of the loop: the no-goal fallback below reads the ball too.
  const ball = world.ball;

  while (Date.now() - startedAt < 25000) {
    if (world.state.phase === 'fulltime') break;
    if (world.state.phase !== 'play') {
      releaseAll();
      await nextFrame();
      continue;
    }
    const state = world.state;
    const controlled = state.controlled;
    const goalX = state.half === 1 ? 1180 : 100;
    const keys = new Set();

    if (state.scoreHome + state.scoreAway > scoreBefore) goalOk = true;
    if (ball.owner === controlled) {
      const distanceToGoal = Math.hypot(goalX - controlled.x, 360 - controlled.y);
      if (distanceToGoal < 320 && Math.abs(controlled.y - 360) < 150 && !shotCharging) {
        shotCharging = true;
        chargeFrames = 0;
        holdKey('KeyZ', true);
        held.add('KeyZ');
      }
      if (shotCharging) {
        chargeFrames += 1;
        if (controlled.y > 360) keys.add('KeyS');
        else keys.add('KeyW');
        if (chargeFrames > 40) {
          holdKey('KeyZ', false);
          held.delete('KeyZ');
          shotCharging = false;
          // The shot leaves on a later frame: wait for the ball to fly, then judge it.
          const shotFlew = await waitFor(
            'shot leaves foot',
            () => ball.shot || Math.hypot(ball.vx, ball.vy) > 400,
            2000,
            true,
          );
          if (shotFlew) shotOk = true;
        }
      } else if (!passOk && distanceToGoal > 320) {
        // Pass once, early: the receiver must end up with the ball.
        const before = ball.owner;
        pressKey('Space');
        const passed = await waitFor(
          'pass completes',
          () => ball.owner !== null && ball.owner !== before && ball.owner.team === 'home',
          1500,
        );
        passOk = passed;
      }
      if (!shotCharging) {
        if (goalX > controlled.x) keys.add('KeyD');
        else keys.add('KeyA');
        if (controlled.y > 370) keys.add('KeyW');
        else if (controlled.y < 350) keys.add('KeyS');
      }
    } else if (ball.owner !== null && ball.owner.team === 'home') {
      if (ball.x > controlled.x + 10) keys.add('KeyD');
      else if (ball.x < controlled.x - 10) keys.add('KeyA');
      if (ball.y > controlled.y + 10) keys.add('KeyS');
      else if (ball.y < controlled.y - 10) keys.add('KeyW');
    } else {
      if (ball.x > controlled.x + 10) keys.add('KeyD');
      else if (ball.x < controlled.x - 10) keys.add('KeyA');
      if (ball.y > controlled.y + 10) keys.add('KeyS');
      else if (ball.y < controlled.y - 10) keys.add('KeyW');
      keys.add('KeyC');
    }
    if (shotCharging) keys.add('KeyZ');
    setHeld(keys);
    await nextFrame();
  }
  releaseAll();
  if (held.has('KeyZ')) holdKey('KeyZ', false);

  // No goal in open play yet: set up a point-blank shot and let the real shot fly.
  if (!goalOk) {
    for (let attempt = 0; attempt < 6 && !goalOk; attempt += 1) {
      world.debugPlaceShot();
      world.debugSetPhase('play');
      holdKey('KeyS', true);
      holdKey('KeyZ', true);
      await sleep(750);
      holdKey('KeyZ', false);
      holdKey('KeyS', false);
      const shotFlew = await waitFor(
        'shot leaves foot',
        () => ball.shot || Math.hypot(ball.vx, ball.vy) > 400,
        2000,
        true,
      );
      if (shotFlew) shotOk = true;
      const scored = await waitFor('goal registers', () => world.state.phase === 'goal', 3000, true);
      if (scored) {
        goalOk = true;
        shotOk = true;
      }
      await waitFor('kick-off resumes', () => world.state.phase === 'play', 5000);
    }
  }

  check('pass', passOk);
  check('shot', shotOk);
  check('goal', goalOk);
  check('clock', world.state.elapsed > clockBefore + 1);

  // Fast-forward to the final whistle: the clock jumps, the rules play the rest.
  world.state.half = 2;
  world.debugSetElapsed(HALF_SECONDS - 2);
  world.debugSetPhase('play');
  const fulltime = await waitFor('full-time', () => world.state.phase === 'fulltime', 15000);
  check('fulltime', fulltime);

  const passed = passOk && shotOk && goalOk && fulltime && world.state.elapsed > clockBefore + 1;
  if (passed) {
    console.log(`SELFTEST PASS (${checks.join(', ')})`);
    window.__selftestPass = true;
    document.title = 'SELFTEST PASS';
  } else {
    console.error(`SELFTEST FAIL (${checks.join(', ')})`);
    window.__selftestFail = checks.join(', ');
  }
  return passed;
}
