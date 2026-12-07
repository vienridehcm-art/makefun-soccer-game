// The screenshot scenes behind ?shot=start|play|goal|end|trophy. Each one plays the real rules
// forward from a fresh world, steered by a simple autopilot (chase the ball, pass when pressed,
// shoot when close to the goal), so the frame is what a real match looks like and the same
// seed always gives the same frame.
import { HALF_SECONDS, STEP } from './config.js';
import { createRandom } from './random.js';
import { ACTION_PASS, ACTION_SHOOT_PRESS, ACTION_SHOOT_RELEASE } from './input.js';
import { EVENT_GOAL } from './world.js';
import { createCup } from './cup.js';
import { SCREEN_FULLTIME, SCREEN_PLAY, SCREEN_TROPHY } from './render.js';

const PLAY_SECONDS = 14;
const GOAL_HUNT_SECONDS = 150;
const SHOT_RANGE = 330;

function goalTargetX(world) {
  const state = world.state;
  return state.half === 1 ? 1180 : 100;
}

/** Where the controlled player wants to run, and what they want to do with the ball. */
function autopilot(world) {
  const state = world.state;
  const controlled = state.controlled;
  const ball = world.ball;
  const goalX = goalTargetX(world);
  const vector = { x: 0, y: 0 };
  let actions = 0;

  function steerToward(x, y) {
    const dx = x - controlled.x;
    const dy = y - controlled.y;
    const length = Math.hypot(dx, dy) || 1;
    vector.x = dx / length;
    vector.y = dy / length;
  }

  if (ball.owner === controlled) {
    // Pass under pressure: a defender closing in means a team-mate must take it.
    if (autopilot.passCd === undefined) autopilot.passCd = 0;
    if (autopilot.passCd > 0) autopilot.passCd -= 1;
    let nearestFoe = Infinity;
    for (const foe of world.players) {
      if (foe.team === 'home') continue;
      nearestFoe = Math.min(nearestFoe, Math.hypot(foe.x - controlled.x, foe.y - controlled.y));
    }
    if (nearestFoe < 110 && autopilot.passCd <= 0) {
      autopilot.passCd = 90;
      actions |= ACTION_PASS;
      return { vector, sprinting: false, actions };
    }
    const distanceToGoal = Math.hypot(goalX - controlled.x, 360 - controlled.y);
    if (distanceToGoal < SHOT_RANGE && Math.abs(controlled.y - 360) < 150) {
      // Close enough to shoot: charge, then let fly at the far post.
      if (autopilot.charge === undefined) autopilot.charge = 0;
      autopilot.charge += 1;
      steerToward(goalX, controlled.y > 360 ? 400 : 320);
      if (autopilot.charge === 1) actions |= ACTION_SHOOT_PRESS;
      else if (autopilot.charge >= 45) {
        actions |= ACTION_SHOOT_RELEASE;
        autopilot.charge = 0;
      }
      return { vector, sprinting: false, actions };
    }
    autopilot.charge = 0;
    steerToward(goalX, 360);
    return { vector, sprinting: distanceToGoal > 260, actions };
  }
  autopilot.charge = 0;
  if (ball.owner !== null && ball.owner.team === 'home') {
    steerToward(ball.x + 160, ball.y);
    return { vector, sprinting: false, actions };
  }
  if (ball.owner !== null) {
    // Press the carrier.
    steerToward(ball.owner.x, ball.owner.y);
    return { vector, sprinting: true, actions };
  }
  steerToward(ball.x, ball.y);
  return { vector, sprinting: true, actions };
}

/** Run the world forward for `seconds` of play, steered by the autopilot, playing through
 * goals and kick-offs so the scene ends in open play rather than a celebration. */
function playForward(world, seconds) {
  let events = 0;
  const steps = Math.round(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    if (world.state.phase === 'play') {
      const orders = autopilot(world);
      const input = { vector: orders.vector, sprinting: orders.sprinting };
      events |= world.step(STEP, input, orders.actions, null);
    } else {
      world.step(STEP, null, 0, null);
    }
    if (world.state.phase === 'fulltime' || world.state.phase === 'halftime') break;
  }
  return events;
}

/**
 * Set `world` to the named scene (start, play, goal, end or trophy; any other name is start)
 * and return the screen to draw over it and the best result to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'goal' && name !== 'end' && name !== 'trophy') {
    // start: the kick-off itself, live: both teams in formation, the ball at the centre
    // spot, the scoreboard and the clock on show. Clear any shot charge the autopilot
    // was holding, so no power bar hangs over the opening frame.
    world.debugSetPhase('play');
    playForward(world, 2);
    world.state.charging = false;
    world.state.shotCharge = 0;
    return { screen: SCREEN_PLAY, best: '' };
  }
  if (name === 'play') {
    world.debugSetScore(1, 0);
    world.debugSetElapsed(46.5);
    world.debugSetPhase('play');
    playForward(world, PLAY_SECONDS);
    return { screen: SCREEN_PLAY, best: '' };
  }
  if (name === 'goal') {
    world.debugSetScore(1, 1);
    world.debugSetElapsed(70);
    world.debugSetPhase('play');
    // Hunt for a real goal: place the shooter close in and let fly, up to six times.
    for (let attempt = 0; attempt < 6; attempt += 1) {
      world.debugPlaceShot();
      world.debugSetPhase('play');
      let scored = false;
      for (let index = 0; index < 5 / STEP; index += 1) {
        const orders = autopilot(world);
        const input = { vector: orders.vector, sprinting: orders.sprinting };
        const events = world.step(STEP, input, orders.actions, null);
        if (events & EVENT_GOAL) {
          scored = true;
          break;
        }
        if (world.state.phase !== 'play') break;
      }
      if (scored) break;
    }
    // Let the celebration run a beat, so the confetti is in the air.
    for (let index = 0; index < 0.6 / STEP; index += 1) world.step(STEP, null, 0, null);
    return { screen: SCREEN_PLAY, best: '' };
  }
  // end: the final whistle, Harbour Reds ahead 2–1. Play the last stretch first, so the
  // full-time panel reports a match that really happened (shots, passes, saves).
  world.state.half = 2;
  world.debugSetElapsed(HALF_SECONDS - 45);
  world.debugSetPhase('play');
  playForward(world, 45);
  world.debugSetScore(2, 1);
  if (world.state.phase !== 'fulltime') {
    world.debugSetElapsed(HALF_SECONDS - 1);
    world.debugSetPhase('play');
    for (let index = 0; index < 4 / STEP; index += 1) {
      const orders = autopilot(world);
      world.step(STEP, { vector: orders.vector, sprinting: orders.sprinting }, orders.actions, null);
      if (world.state.phase === 'fulltime') break;
    }
  }
  if (name === 'trophy') {
    // The cup final, won 2–1 by the Reds: the same played-out final as 'end', with the
    // bracket filled in — Reds beat Cliff Greens in the semi-final, Blues beat Quay
    // Purples in theirs. Confetti in the air, as on the live trophy screen.
    const cup = createCup(createRandom(1));
    cup.semi1 = { home: 'reds', away: 'greens', homeScore: 2, awayScore: 0 };
    cup.semi2 = { home: 'blues', away: 'purples', homeScore: 2, awayScore: 1 };
    cup.final = { home: 'reds', away: 'blues', homeScore: 2, awayScore: 1 };
    cup.stage = 'done';
    cup.champion = 'reds';
    world.celebrate();
    return { screen: SCREEN_TROPHY, best: 'Harbour Reds 2 – 1 Bay Blues', cup };
  }
  return { screen: SCREEN_FULLTIME, best: 'Harbour Reds 2 – 1 Bay Blues' };
}
