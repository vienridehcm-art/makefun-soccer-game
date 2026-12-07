// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The
// match moves between six screens: title, play, paused, half-time, goal (inside play) and
// full time.
//
// ?seed=N fixes the match's random moments. ?shot=start|play|goal|end (with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets window.__shotReady for a
// screenshot. ?selftest=1 runs the scripted self-test through the real input handlers.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_FULLTIME, EVENT_GOAL, EVENT_HALFTIME, EVENT_OUT, EVENT_PASS, EVENT_SAVE, EVENT_SHOT, EVENT_TACKLE, EVENT_WHISTLE } from './world.js';
import { ACTION_CLICK_PASS, ACTION_CONFIRM, ACTION_CUP, ACTION_PASS, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_CUP, SCREEN_FULLTIME, SCREEN_HALFTIME, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_TROPHY } from './render.js';
import { createSounds } from './sounds.js';
import { createCup, cupTeamName, nextCupFixture, recordCupResult } from './cup.js';
import { stageShot } from './shots.js';
import { runSelftest } from './selftest.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const selftest = params.get('selftest') === '1';
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
// A hook for the self-test and for probing the match from the console; the game never reads it.
window.__world = world;
const renderer = createRenderer(canvas);
const sounds = createSounds();

function readBest() {
  try {
    return window.localStorage.getItem(BEST_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, value);
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, scene.best, 1.2, scene.cup ?? null);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let nowSeconds = 0;
  // The Harbour Cup in progress, or null for a quick match.
  let cup = null;

  // Screen readers (and anyone watching the page's text) hear the screen changes and the goals.
  function announce(message) {
    status.textContent = message;
  }

  function startMatch() {
    sounds.unlock();
    sounds.whistle(1);
    if (cup !== null) cup.inMatch = false;
    world.setFixture('reds', 'blues');
    world.reset();
    screen = SCREEN_PLAY;
    announce('Kick-off. Harbour Reds against Bay Blues.');
  }

  /** Start the next cup tie: the Reds, at home, against the bracket's away team. */
  function startCupFixture(fixture) {
    sounds.unlock();
    sounds.whistle(1);
    cup.inMatch = true;
    world.setFixture(fixture.home, fixture.away);
    world.reset();
    screen = SCREEN_PLAY;
    announce(`Harbour Cup ${fixture.stage}. ${cupTeamName(fixture.home)} against ${cupTeamName(fixture.away)}.`);
  }

  function endMatch() {
    screen = SCREEN_FULLTIME;
    const result = `${world.teamInfo('home').name} ${world.state.scoreHome} – ${world.state.scoreAway} ${world.teamInfo('away').name}`;
    if (best !== result) {
      best = result;
      saveBest(best);
    }
    if (cup !== null && cup.inMatch) {
      const outcome = recordCupResult(cup, world.state.scoreHome, world.state.scoreAway);
      announce(`Full time. ${world.resultText()} ${result}${outcome === 'replay' ? ' The tie is replayed.' : ''}`);
    } else {
      announce(`Full time. ${world.resultText()} ${result}`);
    }
  }

  /** What the match's events sound like and say. */
  function handleEvents(events) {
    if (events & EVENT_GOAL) {
      sounds.cheer();
      announce(`Goal! ${world.state.message}`);
    }
    if (events & EVENT_SHOT) sounds.shoot(world.state.lastShotCharge);
    if (events & EVENT_PASS) sounds.pass();
    if (events & EVENT_SAVE) {
      sounds.save();
      announce('Saved by the goalkeeper!');
    }
    if (events & EVENT_TACKLE) sounds.tackle();
    if (events & EVENT_OUT) sounds.whistle(1);
    if (events & EVENT_HALFTIME) {
      sounds.whistle(2);
      screen = SCREEN_HALFTIME;
      announce('Half-time.');
    }
    if (events & EVENT_FULLTIME) {
      sounds.longWhistle();
      endMatch();
    }
    if (events & EVENT_WHISTLE) sounds.whistle(1);
  }

  function handleActions(actions) {
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      } else if (screen === SCREEN_CUP) {
        cup = null;
        screen = SCREEN_TITLE;
        announce('Harbour Cup Soccer. Press Space or click to kick off.');
      }
      return;
    }
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_CUP) {
        sounds.click();
        cup = createCup(createRandom(seed + 7));
        screen = SCREEN_CUP;
        announce('Harbour Cup. Four teams, semi-final and final.');
        return;
      }
      if (actions & (ACTION_CONFIRM | ACTION_PASS | ACTION_CLICK_PASS)) {
        sounds.click();
        startMatch();
      }
      return;
    }
    if (screen === SCREEN_CUP) {
      if (actions & (ACTION_CONFIRM | ACTION_PASS | ACTION_CLICK_PASS)) {
        sounds.click();
        const fixture = nextCupFixture(cup);
        if (fixture !== null) {
          startCupFixture(fixture);
        } else if (cup.stage === 'done' && cup.champion === 'reds') {
          screen = SCREEN_TROPHY;
          world.celebrate();
          announce('Harbour Cup champions! Harbour Reds lift the trophy.');
        } else {
          cup = null;
          screen = SCREEN_TITLE;
        }
      }
      return;
    }
    if (screen === SCREEN_TROPHY) {
      if (actions & (ACTION_CONFIRM | ACTION_PASS | ACTION_CLICK_PASS)) {
        sounds.click();
        screen = SCREEN_CUP;
        announce('Harbour Cup bracket.');
      }
      return;
    }
    if (screen === SCREEN_HALFTIME) {
      if (actions & (ACTION_CONFIRM | ACTION_PASS | ACTION_CLICK_PASS)) {
        sounds.click();
        world.startSecondHalf();
        screen = SCREEN_PLAY;
        announce(`Second half. ${world.teamInfo('away').name} kick off.`);
      }
      return;
    }
    if (screen === SCREEN_FULLTIME) {
      if (actions & (ACTION_CONFIRM | ACTION_PASS | ACTION_CLICK_PASS)) {
        sounds.click();
        if (cup !== null && cup.inMatch) {
          cup.inMatch = false;
          screen = SCREEN_CUP;
          announce('Harbour Cup bracket.');
        } else {
          startMatch();
        }
      }
    }
  }

  /** One fixed step of the match. `actions` is this frame's input, used on the first step only. */
  function step(actions) {
    if (screen === SCREEN_TITLE || screen === SCREEN_CUP || screen === SCREEN_TROPHY) {
      // Menu screens: the title drift (or a frozen full-time pitch) runs on its own.
      world.step(STEP, null, 0, null);
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    // The click point arrives in canvas pixels: scale it onto the pitch for a click-pass.
    const click = actions & ACTION_CLICK_PASS ? renderer.toLogical(input.clickPoint().x, input.clickPoint().y) : null;
    const events = world.step(STEP, input, actions, click);
    handleEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    accumulator += dt;
    nowSeconds += dt;
    // The frame's one-shot presses are taken once and shared: the screens take the
    // confirm/pause presses, the match takes the pass/shoot/click presses.
    const actions = input.takeActions();
    handleActions(actions);
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY || screen === SCREEN_CUP || screen === SCREEN_TROPHY) {
      let first = true;
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY || screen === SCREEN_CUP || screen === SCREEN_TROPHY)) {
        step(first ? actions : 0);
        first = false;
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world, screen, best, nowSeconds, cup);
  }

  // Leaving the tab pauses a running match rather than letting it play unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Harbour Cup Soccer. Press Space or click to kick off.');
  requestAnimationFrame(frame);

  if (selftest) {
    // Let the loop settle, then drive the scripted match through the real key handlers.
    setTimeout(() => {
      runSelftest(world, input).catch((error) => {
        console.error(`SELFTEST FAIL: ${error}`);
        window.__selftestFail = String(error);
      });
    }, 500);
  }
}

if (shot) runShot(shot);
else runGame();
