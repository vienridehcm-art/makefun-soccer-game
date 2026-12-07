// The match itself, with no drawing and no browser in it: the pitch, the two teams, the ball,
// passing, shooting, tackling, stamina, the goalkeeper, the clock, halves and restarts.
// step() advances one fixed step and returns what happened as bit flags, so the caller can
// react (sounds, announcements) without the world knowing about screens or sound. Nothing
// here allocates after createWorld returns.
//
// The mechanics are top-level exported functions, so the depth of the match is visible in
// the source outline: each one takes the world it works on — a bare `state`, `ball` or
// `players` for the pure helpers, one `ctx` object ({ players, ball, particles, state,
// random }) for the rules that touch several parts at once. createWorld only assembles the
// pieces (the two teams, the ball, the particles, the state) and hands back the API.

import { BALL, CUP_TEAMS, FIELD, FORMATION, GOAL, HALF_SECONDS, MINUTES_PER_SECOND, PASS, PITCH, PLAYER, SHOT } from './config.js';
import { ACTION_CLICK_PASS, ACTION_PASS, ACTION_SHOOT_PRESS, ACTION_SHOOT_RELEASE } from './input.js';

export const EVENT_GOAL = 1;
export const EVENT_PASS = 2;
export const EVENT_SHOT = 4;
export const EVENT_SAVE = 8;
export const EVENT_HALFTIME = 16;
export const EVENT_FULLTIME = 32;
export const EVENT_WHISTLE = 64;
export const EVENT_TACKLE = 128;
export const EVENT_OUT = 256;

const PITCH_WIDTH = PITCH.right - PITCH.left;
const PITCH_HEIGHT = PITCH.bottom - PITCH.top;
const GOAL_CENTRE_Y = (GOAL.mouthTop + GOAL.mouthBottom) / 2;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Where a player stands when the whistle blows, from the formation fractions. */
function formationSpot(team, roleIndex, half) {
  const spot = FORMATION[roleIndex];
  const attack = attackDirection(team, half);
  const ownGoalX = attack > 0 ? PITCH.left : PITCH.right;
  return {
    x: ownGoalX + attack * spot.x * PITCH_WIDTH,
    y: PITCH.top + spot.y * PITCH_HEIGHT,
  };
}

/** +1 when the team attacks the right-hand goal, -1 when it attacks the left. */
function attackDirection(team, half) {
  const homeAttacksRight = half === 1;
  if (team === 'home') return homeAttacksRight ? 1 : -1;
  return homeAttacksRight ? -1 : 1;
}

/** The goal a team defends, this half: its own goal line. */
export function ownGoalXFor(team, half) {
  return attackDirection(team, half) > 0 ? PITCH.left : PITCH.right;
}

/** The goal line a team attacks, this half: a goal there is theirs. */
export function goalLineXFor(team, half) {
  return attackDirection(team, half) > 0 ? PITCH.right : PITCH.left;
}

/** The cup team filling a side: its name, short name and kit for the scoreboard and shirts. */
export function teamInfo(state, side) {
  return CUP_TEAMS[state.kit[side]];
}

export function showMessage(state, text, seconds) {
  state.message = text;
  state.messageTimer = seconds;
}

export function spawnConfetti(particles, random) {
  const colours = ['#ffd54a', '#d7263d', '#1d5fb8', '#ffffff', '#2ecc71', '#ff9f43'];
  let spawned = 0;
  for (const p of particles) {
    if (spawned >= 70) break;
    if (p.active) continue;
    p.active = true;
    p.x = PITCH.left + random() * PITCH_WIDTH;
    p.y = PITCH.top - 10 - random() * 60;
    p.vx = (random() - 0.5) * 90;
    p.vy = 60 + random() * 140;
    p.life = 2.2 + random() * 0.8;
    p.color = colours[Math.floor(random() * colours.length)];
    p.size = 4 + random() * 4;
    p.rot = random() * Math.PI * 2;
    p.vr = (random() - 0.5) * 12;
    spawned += 1;
  }
}

export function updateParticles(particles, dt) {
  for (const p of particles) {
    if (!p.active) continue;
    p.life -= dt;
    if (p.life <= 0) {
      p.active = false;
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    p.vy += 30 * dt;
  }
}

/** The nearest outfield player of a team to a point. */
export function nearestOutfield(players, team, x, y) {
  let best = null;
  let bestDistance = Infinity;
  for (const player of players) {
    if (player.team !== team || player.role === 'GK') continue;
    const d = distance(player.x, player.y, x, y);
    if (d < bestDistance) {
      bestDistance = d;
      best = player;
    }
  }
  return best;
}

/** The nearest player of a team (any role) to a point. */
export function nearestPlayer(players, team, x, y) {
  let best = null;
  let bestDistance = Infinity;
  for (const player of players) {
    if (player.team !== team) continue;
    const d = distance(player.x, player.y, x, y);
    if (d < bestDistance) {
      bestDistance = d;
      best = player;
    }
  }
  return best;
}

/** Hand control to the home outfield player best placed to play the ball. */
export function chooseControlled(players, ball, state) {
  const current = state.controlled;
  let best = current;
  let bestDistance = distance(current.x, current.y, ball.x, ball.y);
  for (const player of players) {
    if (player.team !== 'home' || player.role === 'GK') continue;
    const d = distance(player.x, player.y, ball.x, ball.y);
    if (d < bestDistance - 60) {
      bestDistance = d;
      best = player;
    }
  }
  state.controlled = best;
}

/** How fast the away team plays: faster and keener as the match wears on. */
export function opponentPace(state) {
  const progress = state.elapsed / HALF_SECONDS + (state.half - 1);
  const chasing = Math.max(0, state.scoreHome - state.scoreAway) * 0.04;
  return Math.min(1.32, 1 + 0.06 * progress + chasing);
}

/** Where a goalkeeper stands: on the line between the ball and the middle of the goal. */
export function goalkeeperTarget(ball, team, half) {
  const goalX = ownGoalXFor(team, half);
  const t = clamp((ball.x - goalX) / (PITCH_WIDTH * 0.6), 0, 1);
  const depth = 14 + 26 * (1 - t);
  // The keeper shades towards the ball's side of the goal, but only a little: the corners
  // stay open, so a placed finish beats a keeper who stands on the ball's line.
  const y = clamp(GOAL_CENTRE_Y + (ball.y - GOAL_CENTRE_Y) * 0.1, GOAL.mouthTop + 16, GOAL.mouthBottom - 16);
  // Inside the pitch from the keeper's own goal line, towards the ball.
  const inward = attackDirection(team, half);
  return { x: goalX + inward * depth, y };
}

/** Steer a player towards a target point, at up to `speed`, with a soft arrival. */
export function steerPlayer(player, targetX, targetY, speed, dt) {
  const dx = targetX - player.x;
  const dy = targetY - player.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) {
    player.vx = 0;
    player.vy = 0;
    return;
  }
  const arrive = d < 40 ? speed * (d / 40) : speed;
  player.vx = (dx / d) * arrive;
  player.vy = (dy / d) * arrive;
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  if (d > 8) player.facing = { x: dx / d, y: dy / d };
}

export function clampPlayerToPitch(player) {
  player.x = clamp(player.x, PITCH.left - 26, PITCH.right + 26);
  player.y = clamp(player.y, PITCH.top - 20, PITCH.bottom + 20);
}

export function spendStamina(player, sprinting, dt) {
  if (sprinting && player.stamina > 0) {
    player.stamina = Math.max(0, player.stamina - PLAYER.staminaDrain * dt);
  } else {
    const moving = Math.hypot(player.vx, player.vy) > 20;
    player.stamina = Math.min(100, player.stamina + (moving ? PLAYER.staminaRegenMoving : PLAYER.staminaRegen) * dt);
  }
}

export function playerSpeed(player, sprinting, ball, state) {
  const tired = 0.8 + 0.2 * (player.stamina / 100);
  const base = player.role === 'GK' ? PLAYER.goalkeeperSpeed : PLAYER.speed;
  const pace = player.team === 'away' ? opponentPace(state) : 1;
  const carrying = ball.owner === player ? PLAYER.dribbleMultiplier : 1;
  return base * tired * pace * carrying * (sprinting && player.stamina > 0 ? PLAYER.sprintMultiplier : 1);
}

/** Pick the teammate a pass should find, from the carrier and the aim. */
export function choosePassTarget(players, carrier, aimX, aimY) {
  let best = null;
  let bestScore = -Infinity;
  for (const player of players) {
    if (player.team !== carrier.team || player === carrier) continue;
    const dx = player.x - carrier.x;
    const dy = player.y - carrier.y;
    const d = Math.hypot(dx, dy);
    if (d < 50) continue;
    const aimLength = Math.hypot(aimX - carrier.x, aimY - carrier.y) || 1;
    const alignment = (dx * (aimX - carrier.x) + dy * (aimY - carrier.y)) / (d * aimLength);
    const score = alignment * 2 - d / 500 + (player.role === 'FW' ? 0.15 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = player;
    }
  }
  return best ?? nearestOutfield(players, carrier.team, carrier.x + (aimX - carrier.x), carrier.y + (aimY - carrier.y));
}

export function updateBall(ball, dt) {
  if (ball.owner !== null) {
    const owner = ball.owner;
    ball.x = owner.x + owner.facing.x * 20;
    ball.y = owner.y + owner.facing.y * 20;
    ball.z = 0;
    ball.vx = owner.vx;
    ball.vy = owner.vy;
    ball.vz = 0;
    return;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;
  if (ball.z > 0) ball.vz -= BALL.gravity * dt;
  if (ball.z <= 0) {
    if (ball.vz < -120) ball.vz = -ball.vz * BALL.bounce;
    else ball.vz = 0;
    ball.z = 0;
  }
  const groundFriction = ball.z > 0 ? BALL.airFriction : BALL.friction;
  const slow = Math.max(0, 1 - groundFriction * dt);
  ball.vx *= slow;
  ball.vy *= slow;
  if (ball.noTrap > 0) ball.noTrap -= dt;
  if (ball.shotTimer > 0) ball.shotTimer -= dt;
  if (Math.hypot(ball.vx, ball.vy) < 60) ball.shot = false;
}

/** Put every player on their formation spot and the ball at the centre spot. */
export function placeForKickoff(ctx, kickoffTeam) {
  const { players, ball, state } = ctx;
  for (const player of players) {
    const index = players.indexOf(player) % FORMATION.length;
    const spot = formationSpot(player.team, index, state.half);
    player.x = spot.x;
    player.y = spot.y;
    player.vx = 0;
    player.vy = 0;
    player.stamina = Math.max(player.stamina, 60);
    player.tackleCd = 0;
    player.trapCd = 0;
    player.shield = 0;
    player.facing = { x: attackDirection(player.team, state.half), y: 0 };
  }
  ball.x = (PITCH.left + PITCH.right) / 2;
  ball.y = (PITCH.top + PITCH.bottom) / 2;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.shot = false;
  const kicker = players.find((p) => p.team === kickoffTeam && p.role === 'FW');
  ball.owner = kicker;
  ball.receiver = null;
  ball.lastTouch = kickoffTeam;
  kicker.shield = 1.0;
  state.kickoffTeam = kickoffTeam;
  state.controlled = players.find((p) => p.team === 'home' && p.role === 'MF');
  state.shotCharge = 0;
  state.charging = false;
}

export function resetWorld(ctx) {
  const { particles, state } = ctx;
  state.phase = 'kickoff';
  state.half = 1;
  state.elapsed = 0;
  state.scoreHome = 0;
  state.scoreAway = 0;
  state.goalTimer = 0;
  state.kickoffTimer = 1.0;
  state.restartTimer = 0;
  state.message = '';
  state.messageTimer = 0;
  state.excitement = 0.25;
  state.stats = { passes: 0, shots: 0, saves: 0, tackles: 0, goals: 0 };
  for (const p of particles) p.active = false;
  placeForKickoff(ctx, 'home');
  showMessage(state, `Kick-off — ${teamInfo(state, 'home').name}`, 1.2);
}

/** The AI's orders for one player: where to run, and whether to sprint there. */
export function aiOrders(ctx, player) {
  const { players, ball, state, random } = ctx;
  const teamHasBall = ball.owner !== null && ball.owner.team === player.team;
  const defending = ball.owner !== null && ball.owner.team !== player.team;
  const attack = attackDirection(player.team, state.half);
  const index = players.indexOf(player) % FORMATION.length;
  const spot = formationSpot(player.team, index, state.half);
  // Formation spots drift towards the ball, so the team stays compact around play.
  const shifted = {
    x: spot.x + (ball.x - spot.x) * 0.22,
    y: spot.y + (ball.y - spot.y) * 0.3,
  };

  if (player.role === 'GK') {
    const target = goalkeeperTarget(ball, player.team, state.half);
    // A shot at the goal sends the keeper diving for the intercept point — but only once
    // the shot has been travelling a beat, so a point-blank finish beats the dive.
    if (ball.shot && ball.shotTimer <= 0 && ball.owner === null) {
      const lineX = ownGoalXFor(player.team, state.half);
      // Dive only at a shot travelling towards this keeper's own goal, this half.
      const headingForGoal = (lineX - ball.x) * ball.vx > 0 && Math.abs(ball.vx) > 50;
      if (headingForGoal && Math.abs(ball.y - GOAL_CENTRE_Y) < 260) {
        const timeToLine = Math.abs((lineX - ball.x) / (ball.vx || 1));
        // The keeper reads the shot's line, but not perfectly: a placed finish can
        // still find the corner the dive does not cover.
        const interceptY = clamp(ball.y + ball.vy * timeToLine + (random() - 0.5) * 60, GOAL.mouthTop - 30, GOAL.mouthBottom + 30);
        return { x: lineX + attack * 26, y: interceptY, sprint: true };
      }
    }
    return { x: target.x, y: target.y, sprint: false };
  }

  if (ball.owner === null) {
    // A loose ball: the intended receiver chases it, then the nearest of each team.
    if (ball.receiver === player) {
      return { x: ball.x + ball.vx * 0.15, y: ball.y + ball.vy * 0.15, sprint: distance(player.x, player.y, ball.x, ball.y) > 120 };
    }
    const chaser = nearestOutfield(players, player.team, ball.x, ball.y);
    if (chaser === player) {
      return { x: ball.x + ball.vx * 0.15, y: ball.y + ball.vy * 0.15, sprint: distance(player.x, player.y, ball.x, ball.y) > 120 };
    }
    return { x: shifted.x, y: shifted.y, sprint: false };
  }

  if (teamHasBall) {
    if (ball.owner === player) return { x: player.x, y: player.y, sprint: false };
    // Off the ball: push up the pitch and offer a run into space ahead of the carrier.
    const ahead = {
      x: clamp(shifted.x + attack * 130, PITCH.left + 40, PITCH.right - 40),
      y: clamp(shifted.y + (ball.y - shifted.y) * 0.4, PITCH.top + 30, PITCH.bottom - 30),
    };
    if (player.role === 'FW') {
      ahead.x = clamp(spot.x + attack * 200, PITCH.left + 40, PITCH.right - 40);
    }
    return { x: ahead.x, y: ahead.y, sprint: false };
  }

  if (defending) {
    // Pressing: the nearest hunts the carrier, the next cuts the passing lane.
    const carrier = ball.owner;
    const presser = nearestOutfield(players, player.team, carrier.x, carrier.y);
    if (presser === player) {
      return { x: carrier.x + carrier.vx * 0.12, y: carrier.y + carrier.vy * 0.12, sprint: distance(player.x, player.y, carrier.x, carrier.y) > 90 };
    }
    const second = players
      .filter((p) => p.team === player.team && p.role !== 'GK' && p !== presser)
      .sort((a, b) => distance(a.x, a.y, carrier.x, carrier.y) - distance(b.x, b.y, carrier.x, carrier.y))[0];
    if (second === player) {
      const teamMate = nearestOutfield(players, carrier.team, carrier.x + attackDirection(carrier.team, state.half) * 160, carrier.y);
      const laneX = teamMate ? (carrier.x + teamMate.x) / 2 : shifted.x;
      const laneY = teamMate ? (carrier.y + teamMate.y) / 2 : shifted.y;
      return { x: laneX, y: laneY, sprint: false };
    }
    return { x: shifted.x, y: shifted.y, sprint: false };
  }
  return { x: shifted.x, y: shifted.y, sprint: false };
}

export function doPass(ctx, carrier, aimX, aimY) {
  const { players, ball, state } = ctx;
  const target = choosePassTarget(players, carrier, aimX, aimY);
  if (target === null) return 0;
  const travelX = target.x + target.vx * 0.2 - carrier.x;
  const travelY = target.y + target.vy * 0.2 - carrier.y;
  const travel = Math.hypot(travelX, travelY) || 1;
  const speed = clamp(280 + travel * 0.55, PASS.minSpeed, PASS.maxSpeed);
  ball.owner = null;
  ball.receiver = target;
  ball.vx = (travelX / travel) * speed;
  ball.vy = (travelY / travel) * speed;
  ball.vz = PASS.hop;
  ball.x = carrier.x + carrier.facing.x * 18;
  ball.y = carrier.y + carrier.facing.y * 18;
  ball.z = 0;
  ball.shot = false;
  ball.noTrap = 0.25;
  ball.lastTouch = carrier.team;
  carrier.trapCd = 0.3;
  state.stats.passes += 1;
  return EVENT_PASS;
}

export function doShoot(ctx, shooter, aimY) {
  const { ball, state, random } = ctx;
  const charge = state.shotCharge;
  const targetX = goalLineXFor(shooter.team, state.half);
  const spread = (1 - charge) * 26;
  const targetY = clamp(aimY + (random() - 0.5) * spread * 2, GOAL.mouthTop + 12, GOAL.mouthBottom - 12);
  const dx = targetX - shooter.x;
  const dy = targetY - shooter.y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = SHOT.minSpeed + charge * (SHOT.maxSpeed - SHOT.minSpeed);
  ball.owner = null;
  ball.receiver = null;
  ball.vx = (dx / d) * speed;
  ball.vy = (dy / d) * speed;
  ball.vz = charge * SHOT.maxRise * (0.85 + random() * 0.3);
  ball.x = shooter.x + shooter.facing.x * 18;
  ball.y = shooter.y + shooter.facing.y * 18;
  ball.z = 0;
  ball.shot = true;
  ball.shotTimer = 0.2;
  ball.noTrap = 0.3;
  ball.lastTouch = shooter.team;
  shooter.trapCd = 0.3;
  state.stats.shots += 1;
  state.lastShotCharge = charge;
  state.shotCharge = 0;
  state.charging = false;
  return EVENT_SHOT;
}

/** A loose ball is trapped by the nearest player close enough and low enough. */
export function trapLooseBall(ctx) {
  const { players, ball, state } = ctx;
  if (ball.owner !== null || ball.z > 34 || ball.noTrap > 0) return;
  let best = null;
  let bestDistance = Infinity;
  for (const player of players) {
    if (player.trapCd > 0) continue;
    const d = distance(player.x, player.y, ball.x, ball.y);
    const reach = player === ball.receiver ? PLAYER.trapRadius + 16 : PLAYER.trapRadius;
    if (d < reach && d < bestDistance) {
      bestDistance = d;
      best = player;
    }
  }
  if (best === null) return;
  ball.owner = best;
  ball.receiver = null;
  ball.shot = false;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  best.shield = 0.8;
  best.trapCd = 0.2;
  if (best.team === 'home') chooseControlled(players, ball, state);
}

/** A defender close to the carrier takes the ball, unless the carrier is shielded. */
export function tryTackles(ctx) {
  const { players, ball, state } = ctx;
  if (ball.owner === null) return 0;
  const carrier = ball.owner;
  if (carrier.shield > 0) return 0;
  for (const player of players) {
    if (player.team === carrier.team || player.tackleCd > 0) continue;
    if (distance(player.x, player.y, carrier.x, carrier.y) < PLAYER.tackleRadius) {
      ball.owner = player;
      ball.receiver = null;
      ball.shot = false;
      player.tackleCd = PLAYER.tackleCooldown;
      player.shield = 0.8;
      player.trapCd = 0.2;
      // Counted once per steal, and only for the player's own team: the panel's
      // shots and passes are home-only too, so the tackle count reads the same way.
      if (player.team === 'home') state.stats.tackles += 1;
      if (player.team === 'home') chooseControlled(players, ball, state);
      return EVENT_TACKLE;
    }
  }
  return 0;
}

/** The keeper smothers a shot that reaches them, and the ball spills loose. */
export function tryGoalkeeperSave(ctx) {
  const { players, ball, state, random } = ctx;
  if (ball.owner !== null || !ball.shot) return 0;
  for (const player of players) {
    if (player.role !== 'GK') continue;
    // A save only counts against a shot travelling towards this keeper's own goal, this half.
    const towardGoal = (ownGoalXFor(player.team, state.half) - ball.x) * ball.vx > 0 && Math.abs(ball.vx) > 80;
    if (!towardGoal) continue;
    const reach = player.sprinting ? 28 : 24;
    if (distance(player.x, player.y, ball.x, ball.y) < reach && ball.z < 70) {
      ball.vx = -ball.vx * 0.35 + (random() - 0.5) * 260;
      ball.vy = (random() - 0.5) * 420;
      ball.vz = 160 + random() * 120;
      ball.shot = false;
      ball.lastTouch = player.team;
      player.trapCd = 0.4;
      state.stats.saves += 1;
      return EVENT_SAVE;
    }
  }
  return 0;
}

/** The ball has left the pitch: throw-in, corner or goal kick, then play resumes. */
export function handleOutOfBounds(ctx) {
  const { players, ball, state } = ctx;
  if (ball.owner !== null) return 0;
  const outTop = ball.y < PITCH.top;
  const outBottom = ball.y > PITCH.bottom;
  const outLeft = ball.x < PITCH.left;
  const outRight = ball.x > PITCH.right;
  if (!outTop && !outBottom && !outLeft && !outRight) return 0;
  const inMouth = ball.y > GOAL.mouthTop && ball.y < GOAL.mouthBottom && ball.z < GOAL.crossbar;
  if ((outLeft || outRight) && inMouth) return 0; // a goal, handled by checkGoal
  let team;
  let message;
  let spotX = clamp(ball.x, PITCH.left + 30, PITCH.right - 30);
  let spotY = clamp(ball.y, PITCH.top + 30, PITCH.bottom - 30);
  if (outTop || outBottom) {
    team = ball.lastTouch === 'home' ? 'away' : 'home';
    message = `Throw-in — ${teamInfo(state, team).name}`;
    spotY = outTop ? PITCH.top + 24 : PITCH.bottom - 24;
  } else {
    // Behind the goal: a corner when the attackers touched it last, else a goal kick.
    const attackingRight = ball.x > (PITCH.left + PITCH.right) / 2;
    const attackingTeam = attackingRight ? (state.half === 1 ? 'home' : 'away') : (state.half === 1 ? 'away' : 'home');
    if (ball.lastTouch === attackingTeam) {
      team = attackingTeam === 'home' ? 'away' : 'home';
      message = `Goal kick — ${teamInfo(state, team).name}`;
      spotX = team === 'home' ? PITCH.left + 130 : PITCH.right - 130;
      spotY = GOAL_CENTRE_Y;
    } else {
      team = attackingTeam;
      message = `Corner — ${teamInfo(state, team).name}`;
      spotX = attackingRight ? PITCH.right - 40 : PITCH.left + 40;
      spotY = ball.y < GOAL_CENTRE_Y ? PITCH.top + 40 : PITCH.bottom - 40;
    }
  }
  // The goalkeeper takes a goal kick; anyone may take a throw-in or a corner.
  const taker = message.startsWith('Goal kick')
    ? nearestPlayer(players, team, spotX, spotY)
    : nearestOutfield(players, team, spotX, spotY);
  ball.owner = taker;
  ball.receiver = null;
  ball.x = taker.x;
  ball.y = taker.y;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.shot = false;
  taker.shield = 0.6;
  state.restartTimer = 0.8;
  showMessage(state, message, 1.4);
  if (team === 'home') chooseControlled(players, ball, state);
  return EVENT_OUT;
}

/** The ball has crossed a goal line inside the mouth and under the bar. */
export function checkGoal(ctx) {
  const { ball, state } = ctx;
  if (ball.owner !== null) return 0;
  const inMouth = ball.y > GOAL.mouthTop && ball.y < GOAL.mouthBottom && ball.z < GOAL.crossbar;
  if (!inMouth) return 0;
  // The whole ball must cross: the centre has to be a full ball radius past the line.
  // The scorer is whichever team attacks the line that was crossed, this half.
  if (ball.x <= PITCH.left - BALL.radius) {
    return registerGoal(ctx, goalLineXFor('home', state.half) === PITCH.left ? 'home' : 'away');
  }
  if (ball.x >= PITCH.right + BALL.radius) {
    return registerGoal(ctx, goalLineXFor('home', state.half) === PITCH.right ? 'home' : 'away');
  }
  return 0;
}

export function registerGoal(ctx, team) {
  const { ball, state, particles, random } = ctx;
  if (team === 'home') state.scoreHome += 1;
  else state.scoreAway += 1;
  state.stats.goals += 1;
  // The team that conceded kicks off again, whatever the scoreline says.
  state.concededTeam = team === 'home' ? 'away' : 'home';
  state.phase = 'goal';
  state.goalTimer = 2.8;
  state.excitement = 1;
  spawnConfetti(particles, random);
  showMessage(state, `${teamInfo(state, team).name} score`, 2.6);
  ball.owner = null;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  return EVENT_GOAL;
}

/** The title screen's backdrop: players drift to their spots, the ball rests at centre. */
export function stepTitle(ctx, dt) {
  const { players, ball, particles, state } = ctx;
  for (const player of players) {
    const index = players.indexOf(player) % FORMATION.length;
    const spot = formationSpot(player.team, index, 1);
    steerPlayer(player, spot.x, spot.y, PLAYER.speed * 0.35, dt);
    clampPlayerToPitch(player);
  }
  ball.x = (PITCH.left + PITCH.right) / 2;
  ball.y = (PITCH.top + PITCH.bottom) / 2;
  ball.z = 0;
  updateParticles(particles, dt);
  state.excitement = Math.max(0.2, state.excitement - dt * 0.05);
}

/** Start the second half: ends swap, the away team kicks off. */
export function startSecondHalf(ctx) {
  const { state } = ctx;
  state.half = 2;
  state.elapsed = 0;
  placeForKickoff(ctx, 'away');
  state.phase = 'kickoff';
  state.kickoffTimer = 1.0;
  showMessage(state, `Second half — ${teamInfo(state, 'away').name} kick off`, 1.4);
  return EVENT_WHISTLE;
}

/** The clock as the crowd sees it: 00:00 to 45:00, then 45:00 to 90:00. */
export function clockText(state) {
  // Round the accumulated seconds: the fixed 1/60 s steps drift a second low at the
  // half boundaries if the fraction is truncated instead.
  const totalSeconds = Math.round(state.elapsed * MINUTES_PER_SECOND * 60);
  const minutes = (state.half - 1) * 45 + Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function resultText(state) {
  if (state.scoreHome > state.scoreAway) return `${teamInfo(state, 'home').name} win!`;
  if (state.scoreAway > state.scoreHome) return `${teamInfo(state, 'away').name} win!`;
  return 'A draw — honours even';
}

/**
 * One fixed step. `input` is {vector, sprinting} for the controlled player (null on the
 * title screen), `actions` the ACTION_* flags taken this frame, `click` a pitch point for a
 * click-pass or null. Returns the EVENT_* flags of what happened.
 */
export function stepWorld(ctx, dt, input, actions, click) {
  const { players, ball, state } = ctx;
  let events = 0;
  updateParticles(ctx.particles, dt);
  if (state.messageTimer > 0) {
    state.messageTimer -= dt;
    if (state.messageTimer <= 0) state.message = '';
  }
  state.excitement = Math.max(0.2, state.excitement - dt * 0.04);

  if (state.phase === 'idle') {
    stepTitle(ctx, dt);
    return 0;
  }
  if (state.phase === 'goal') {
    state.goalTimer -= dt;
    // Players jog back towards their spots while the crowd celebrates.
    for (const player of players) {
      const index = players.indexOf(player) % FORMATION.length;
      const spot = formationSpot(player.team, index, state.half);
      steerPlayer(player, spot.x, spot.y, PLAYER.speed * 0.4, dt);
    }
    if (state.goalTimer <= 0) {
      placeForKickoff(ctx, state.concededTeam);
      state.phase = 'kickoff';
      state.kickoffTimer = 1.0;
      showMessage(state, 'Kick-off', 1.0);
    }
    return events;
  }
  if (state.phase === 'halftime' || state.phase === 'fulltime') return 0;
  if (state.phase === 'kickoff') {
    state.kickoffTimer -= dt;
    if (state.kickoffTimer <= 0) state.phase = 'play';
    return 0;
  }

  // Playing: the clock runs, and the half can end.
  state.elapsed += dt;
  if (state.elapsed >= HALF_SECONDS) {
    if (state.half === 1) {
      state.phase = 'halftime';
      // Leave elapsed at 90 s so the half-time scoreboard still reads 45:00;
      // startSecondHalf() resets it when the second half begins.
      showMessage(state, 'Half-time', 3);
      return EVENT_HALFTIME;
    }
    state.phase = 'fulltime';
    state.elapsed = HALF_SECONDS;
    return EVENT_FULLTIME;
  }

  for (const player of players) {
    if (player.tackleCd > 0) player.tackleCd -= dt;
    if (player.trapCd > 0) player.trapCd -= dt;
    if (player.shield > 0) player.shield -= dt;
  }
  if (state.restartTimer > 0) {
    state.restartTimer -= dt;
    updateBall(ball, dt);
    return events;
  }

  const controlled = state.controlled;
  // `input` is either the live input handler (vector()/sprinting() methods) or a plain
  // steering object {vector, sprinting} from the screenshot autopilot.
  const vector = input
    ? typeof input.vector === 'function'
      ? input.vector()
      : input.vector
    : { x: 0, y: 0 };
  const wantsSprint = input
    ? typeof input.sprinting === 'function'
      ? input.sprinting()
      : input.sprinting
    : false;

  // The controlled player's shot charge builds while the shoot key is held.
  if (actions & ACTION_SHOOT_PRESS) state.charging = true;
  if (state.charging && ball.owner === controlled) {
    state.shotCharge = Math.min(1, state.shotCharge + dt / SHOT.chargeSeconds);
  }
  // Losing the ball cancels the shot: no power bar without the ball.
  if (state.charging && ball.owner !== controlled) {
    state.charging = false;
    state.shotCharge = 0;
  }
  if ((actions & ACTION_SHOOT_RELEASE) && state.charging) {
    if (ball.owner === controlled) {
      const aimY = GOAL_CENTRE_Y + vector.y * 46;
      events |= doShoot(ctx, controlled, aimY);
    }
    state.charging = false;
    state.shotCharge = 0;
  }
  if (actions & ACTION_PASS) {
    if (ball.owner === controlled) {
      const aimX = controlled.x + (vector.x !== 0 || vector.y !== 0 ? vector.x : controlled.facing.x) * 200;
      const aimY = controlled.y + (vector.x !== 0 || vector.y !== 0 ? vector.y : controlled.facing.y) * 200;
      events |= doPass(ctx, controlled, aimX, aimY);
    }
  }
  if (actions & ACTION_CLICK_PASS && click !== null) {
    if (ball.owner === controlled) {
      events |= doPass(ctx, controlled, click.x, click.y);
    }
  }

  // Move every player: the controlled one by the keys, the rest by their AI orders.
  for (const player of players) {
    let target;
    let sprinting = false;
    if (player === controlled) {
      const speed = playerSpeed(player, wantsSprint, ball, state);
      player.sprinting = wantsSprint && player.stamina > 0;
      player.vx = vector.x * speed;
      player.vy = vector.y * speed;
      player.x += player.vx * dt;
      player.y += player.vy * dt;
      if (vector.x !== 0 || vector.y !== 0) player.facing = { x: vector.x, y: vector.y };
      spendStamina(player, player.sprinting, dt);
    } else {
      const orders = aiOrders(ctx, player);
      target = orders;
      sprinting = orders.sprint;
      player.sprinting = sprinting && player.stamina > 0;
      steerPlayer(player, target.x, target.y, playerSpeed(player, sprinting, ball, state), dt);
      spendStamina(player, player.sprinting, dt);
    }
    clampPlayerToPitch(player);
  }

  updateBall(ball, dt);
  events |= tryGoalkeeperSave(ctx);
  trapLooseBall(ctx);
  events |= tryTackles(ctx);
  events |= checkGoal(ctx);
  if (!(events & EVENT_GOAL)) events |= handleOutOfBounds(ctx);

  // The crowd wakes up when the ball is near a goal or flying at one.
  const nearGoal =
    ball.x < PITCH.left + 220 || ball.x > PITCH.right - 220 || (ball.shot && Math.abs(ball.vx) > 500);
  state.excitement = clamp(state.excitement + (nearGoal ? dt * 0.5 : -dt * 0.06), 0.2, 1);
  return events;
}

export function createWorld(random) {
  const players = [];
  for (const team of ['home', 'away']) {
    for (let index = 0; index < FORMATION.length; index += 1) {
      players.push({
        team,
        role: FORMATION[index].role,
        number: team === 'home' ? index + 1 : index + 1,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        facing: { x: team === 'home' ? 1 : -1, y: 0 },
        stamina: 100,
        tackleCd: 0,
        trapCd: 0,
        shield: 0,
        sprinting: false,
        targetX: 0,
        targetY: 0,
      });
    }
  }

  const ball = {
    x: (PITCH.left + PITCH.right) / 2,
    y: (PITCH.top + PITCH.bottom) / 2,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    owner: null,
    receiver: null,
    lastTouch: null,
    shot: false,
    shotTimer: 0,
    /** Seconds a just-kicked ball cannot be trapped: it must clear the feet first. */
    noTrap: 0,
  };

  const particles = [];
  for (let index = 0; index < 90; index += 1) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, color: '#ffffff', size: 4, rot: 0, vr: 0 });
  }

  const state = {
    phase: 'idle',
    half: 1,
    elapsed: 0,
    scoreHome: 0,
    scoreAway: 0,
    controlled: players[4],
    goalTimer: 0,
    kickoffTimer: 0,
    restartTimer: 0,
    message: '',
    messageTimer: 0,
    shotCharge: 0,
    lastShotCharge: 0,
    charging: false,
    excitement: 0.25,
    kickoffTeam: 'home',
    concededTeam: 'home',
    /** Which cup team fills each side: the quick match is always reds vs blues. */
    kit: { home: 'reds', away: 'blues' },
    stats: { passes: 0, shots: 0, saves: 0, tackles: 0, goals: 0 },
  };

  // The one object the top-level mechanics take: everything they touch, nothing else.
  const ctx = { players, ball, particles, state, random };

  // ---- Staging and test hooks: they set a scene, the rules still play it. ----
  function debugSetScore(home, away) {
    state.scoreHome = home;
    state.scoreAway = away;
  }
  function debugSetElapsed(seconds) {
    state.elapsed = seconds;
  }
  function debugSetPhase(phase) {
    state.phase = phase;
  }
  /** Put the ball at a forward's feet, ten yards out, for a point-blank shot. */
  function debugPlaceShot() {
    const shooter = players.find((p) => p.team === 'home' && p.role === 'FW');
    const attack = attackDirection('home', state.half);
    const goalX = attack > 0 ? PITCH.right : PITCH.left;
    shooter.x = goalX - attack * 170;
    shooter.y = GOAL_CENTRE_Y + 20;
    shooter.facing = { x: attack, y: 0 };
    ball.owner = shooter;
    ball.x = shooter.x + attack * 20;
    ball.y = shooter.y;
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.shot = false;
    shooter.shield = 1.5;
    state.controlled = shooter;
    state.shotCharge = 0;
    state.charging = false;
    // The keeper starts on its line, so the shot has a real gap to find.
    const keeper = players.find((p) => p.team === 'away' && p.role === 'GK');
    keeper.x = goalX - attack * 30;
    keeper.y = GOAL.mouthTop + 30;
  }

  const api = {
    state,
    players,
    ball,
    particles,
    reset() {
      resetWorld(ctx);
    },
    step(dt, input, actions, click) {
      return stepWorld(ctx, dt, input, actions, click);
    },
    startSecondHalf: () => startSecondHalf(ctx),
    // Arrow properties, not methods: a method's own name would shadow the top-level
    // function of the same name inside its body and recurse.
    clockText: () => clockText(state),
    resultText: () => resultText(state),
    teamInfo: (side) => teamInfo(state, side),
    /** Pick the teams for this fixture (a cup tie or the quick match). Call before reset(). */
    setFixture(homeKey, awayKey) {
      state.kit = { home: homeKey, away: awayKey };
    },
    /** Confetti without a goal: the trophy screen celebrates with it too. */
    celebrate() {
      spawnConfetti(particles, random);
    },
    debugSetScore,
    debugSetElapsed,
    debugSetPhase,
    debugPlaceShot,
  };
  resetWorld(ctx);
  return api;
}
