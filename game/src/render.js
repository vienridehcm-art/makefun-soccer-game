// Drawing only: the world's state and the current screen in, pixels out. The 1280x720 pitch
// is scaled to fit the window and centred, the margin filled with the backdrop colour. Canvas
// shapes and text throughout: the striped pitch, the marked areas, the goals and their nets,
// the crowd in the stands, the two kits, the ball and its shadow, and the scoreboard.

import { FIELD, FONT, GOAL, PALETTE, PITCH } from './config.js';
import { cupTeamName } from './cup.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_HALFTIME = 'halftime';
export const SCREEN_FULLTIME = 'fulltime';
export const SCREEN_CUP = 'cup';
export const SCREEN_TROPHY = 'trophy';

const PITCH_WIDTH = PITCH.right - PITCH.left;
const PITCH_HEIGHT = PITCH.bottom - PITCH.top;
const GOAL_CENTRE_Y = (GOAL.mouthTop + GOAL.mouthBottom) / 2;
const SKIN = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'];
const BALL_RADIUS = 9;

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  // The crowd: fixed seats in the stands around the pitch, coloured and given a phase so
  // they can jump when the excitement rises. Seeded once, so every render agrees.
  const crowdRandom = createRandom(20261207);
  const crowd = [];
  function addCrowdRow(x0, x1, y0, y1, step) {
    for (let y = y0; y < y1; y += 11) {
      for (let x = x0; x < x1; x += step) {
        if (crowdRandom() < 0.12) continue;
        crowd.push({
          x: x + (crowdRandom() - 0.5) * 5,
          y: y + (crowdRandom() - 0.5) * 4,
          color: PALETTE.crowd[Math.floor(crowdRandom() * PALETTE.crowd.length)],
          phase: crowdRandom() * Math.PI * 2,
        });
      }
    }
  }
  addCrowdRow(16, FIELD.width - 16, 10, PITCH.top - 16, 9);
  addCrowdRow(16, FIELD.width - 16, PITCH.bottom + 16, FIELD.height - 12, 9);
  addCrowdRow(14, PITCH.left - 16, PITCH.top + 10, PITCH.bottom - 10, 9);
  addCrowdRow(PITCH.right + 16, FIELD.width - 14, PITCH.top + 10, PITCH.bottom - 10, 9);

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight = '') {
    const key = `${weight}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function drawCrowd(state, now) {
    const excitement = state.excitement;
    for (const fan of crowd) {
      const jump = excitement > 0.55 ? Math.abs(Math.sin(now * 9 + fan.phase)) * excitement * 7 : 0;
      context.fillStyle = fan.color;
      context.beginPath();
      context.arc(fan.x, fan.y - jump, 3.1, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPitch() {
    // Mowing stripes, then the white markings: boundary, halfway line, centre circle and
    // spot, penalty boxes and arcs, corner arcs.
    const stripes = 12;
    for (let index = 0; index < stripes; index += 1) {
      context.fillStyle = index % 2 === 0 ? PALETTE.pitchLight : PALETTE.pitchDark;
      context.fillRect(PITCH.left + (index * PITCH_WIDTH) / stripes, PITCH.top, PITCH_WIDTH / stripes, PITCH_HEIGHT);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.left, PITCH.top, PITCH_WIDTH, PITCH_HEIGHT);
    context.beginPath();
    context.moveTo((PITCH.left + PITCH.right) / 2, PITCH.top);
    context.lineTo((PITCH.left + PITCH.right) / 2, PITCH.bottom);
    context.stroke();
    context.beginPath();
    context.arc((PITCH.left + PITCH.right) / 2, (PITCH.top + PITCH.bottom) / 2, 72, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc((PITCH.left + PITCH.right) / 2, (PITCH.top + PITCH.bottom) / 2, 4, 0, Math.PI * 2);
    context.fill();
    for (const side of [0, 1]) {
      const boxX = side === 0 ? PITCH.left : PITCH.right - 150;
      const sixX = side === 0 ? PITCH.left : PITCH.right - 62;
      context.strokeRect(boxX, 212, 150, 296);
      context.strokeRect(sixX, 272, 62, 176);
      context.beginPath();
      context.arc(side === 0 ? PITCH.left + 108 : PITCH.right - 108, GOAL_CENTRE_Y, 4, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      const arcX = side === 0 ? PITCH.left + 150 : PITCH.right - 150;
      context.arc(arcX, GOAL_CENTRE_Y, 62, side === 0 ? -Math.PI / 3 : Math.PI - Math.PI / 3, side === 0 ? Math.PI / 3 : Math.PI + Math.PI / 3);
      context.stroke();
    }
    for (const [cx, cy] of [
      [PITCH.left, PITCH.top],
      [PITCH.right, PITCH.top],
      [PITCH.left, PITCH.bottom],
      [PITCH.right, PITCH.bottom],
    ]) {
      context.beginPath();
      context.arc(cx, cy, 14, 0, Math.PI * 2);
      context.stroke();
    }
  }

  function drawGoal(side) {
    // side 0 is the left goal, 1 the right: white posts, a net behind the line, mesh lines.
    const lineX = side === 0 ? PITCH.left : PITCH.right;
    const netX = side === 0 ? lineX - GOAL.depth : lineX;
    context.fillStyle = 'rgba(255,255,255,0.16)';
    context.fillRect(netX, GOAL.mouthTop, GOAL.depth, GOAL.mouthBottom - GOAL.mouthTop);
    context.strokeStyle = 'rgba(255,255,255,0.55)';
    context.lineWidth = 1;
    for (let y = GOAL.mouthTop; y <= GOAL.mouthBottom; y += 12) {
      context.beginPath();
      context.moveTo(netX, y);
      context.lineTo(netX + GOAL.depth, y);
      context.stroke();
    }
    for (let x = netX; x <= netX + GOAL.depth; x += 9) {
      context.beginPath();
      context.moveTo(x, GOAL.mouthTop);
      context.lineTo(x, GOAL.mouthBottom);
      context.stroke();
    }
    context.fillStyle = '#ffffff';
    context.fillRect(lineX - 3, GOAL.mouthTop - 4, 6, 12);
    context.fillRect(lineX - 3, GOAL.mouthBottom - 8, 6, 12);
  }

  function drawPlayer(player, isControlled, team) {
    const isKeeper = player.role === 'GK';
    const shirt = isKeeper ? '#f5c518' : team.shirt;
    const trim = isKeeper ? '#7a5c00' : team.trim;
    // Shadow on the turf.
    context.fillStyle = 'rgba(0,0,0,0.25)';
    context.beginPath();
    context.ellipse(player.x, player.y + 13, 15, 5, 0, 0, Math.PI * 2);
    context.fill();
    if (isControlled) {
      context.strokeStyle = '#ffffff';
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(player.x, player.y, 21, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.moveTo(player.x, player.y - 34);
      context.lineTo(player.x - 6, player.y - 26);
      context.lineTo(player.x + 6, player.y - 26);
      context.closePath();
      context.fill();
    }
    // Legs, body, head: a player seen from above, facing where they run.
    context.fillStyle = team.shorts;
    context.beginPath();
    context.arc(player.x - player.facing.x * 4, player.y + 9, 6, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = shirt;
    context.beginPath();
    context.arc(player.x, player.y, 15, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = trim;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(player.x, player.y, 15, 0, Math.PI * 2);
    context.stroke();
    const skin = SKIN[player.number % SKIN.length];
    context.fillStyle = skin;
    context.beginPath();
    context.arc(player.x + player.facing.x * 4, player.y + player.facing.y * 4 - 3, 6.5, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = isKeeper ? '#3a2c00' : '#ffffff';
    text(String(player.number), player.x, player.y + 5, 13, isKeeper ? '#3a2c00' : '#ffffff', 'center', 'bold');
    // A tired player breathes hard: a faint puff when stamina is low and they sprint.
    if (player.sprinting && player.stamina < 30) {
      context.fillStyle = 'rgba(255,255,255,0.35)';
      context.beginPath();
      context.arc(player.x - player.facing.x * 20, player.y - player.facing.y * 20, 3, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawBall(ball) {
    const groundY = ball.y;
    const lift = ball.z * 0.45;
    const shadowScale = Math.max(0.4, 1 - ball.z / 500);
    context.fillStyle = 'rgba(0,0,0,0.3)';
    context.beginPath();
    context.ellipse(ball.x, groundY + 8, BALL_RADIUS * shadowScale, 3.5 * shadowScale, 0, 0, Math.PI * 2);
    context.fill();
    const y = groundY - lift;
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(ball.x, y, BALL_RADIUS, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#222222';
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(ball.x, y, BALL_RADIUS, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = '#222222';
    context.beginPath();
    context.arc(ball.x, y, 3, 0, Math.PI * 2);
    context.fill();
    for (const [dx, dy] of [[-6, -4], [6, -4], [0, 6]]) {
      context.beginPath();
      context.arc(ball.x + dx, y + dy, 1.8, 0, Math.PI * 2);
      context.fill();
    }
    // A shot leaves a short white trail, so the eye can follow it at speed.
    if (ball.shot) {
      context.strokeStyle = 'rgba(255,255,255,0.45)';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(ball.x, y);
      context.lineTo(ball.x - ball.vx * 0.05, y - ball.vy * 0.05 + lift * 0.1);
      context.stroke();
    }
  }

  function drawParticles(particles) {
    for (const p of particles) {
      if (!p.active) continue;
      context.save();
      context.translate(p.x, p.y);
      context.rotate(p.rot);
      context.fillStyle = p.color;
      context.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      context.restore();
    }
  }

  function drawScoreboard(world) {
    const state = world.state;
    const panelW = 380;
    const panelH = 64;
    const x = (FIELD.width - panelW) / 2;
    const y = 12;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(x, y, panelW, panelH, 10);
    context.fill();
    context.strokeStyle = 'rgba(255,255,255,0.25)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.roundRect(x, y, panelW, panelH, 10);
    context.stroke();
    const score = `${world.teamInfo('home').short} ${state.scoreHome} – ${state.scoreAway} ${world.teamInfo('away').short}`;
    text(score, FIELD.width / 2, y + 30, 26, PALETTE.text, 'center', 'bold');
    const half = state.half === 1 ? '1ST HALF' : '2ND HALF';
    const clock = state.phase === 'fulltime' ? 'FULL TIME' : `${world.clockText()}  ·  ${half}`;
    text(clock, FIELD.width / 2, y + 54, 15, PALETTE.muted, 'center');
  }

  function drawStaminaBar(world) {
    const player = world.state.controlled;
    const x = 18;
    const y = FIELD.height - 34;
    const width = 190;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(x - 8, y - 22, width + 16, 44, 8);
    context.fill();
    text(`STAMINA · #${player.number} ${player.role}`, x, y - 6, 12, PALETTE.muted, 'left', 'bold');
    context.fillStyle = 'rgba(255,255,255,0.2)';
    context.fillRect(x, y + 2, width, 9);
    const stamina = player.stamina / 100;
    context.fillStyle = stamina > 0.5 ? '#2ecc71' : stamina > 0.25 ? '#ffd54a' : '#ff5252';
    context.fillRect(x, y + 2, width * stamina, 9);
  }

  function drawShotBar(world) {
    if (!world.state.charging) return;
    const width = 260;
    const x = (FIELD.width - width) / 2;
    const y = FIELD.height - 52;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(x - 10, y - 8, width + 20, 34, 8);
    context.fill();
    text('SHOT POWER — release to shoot', FIELD.width / 2, y + 4, 12, PALETTE.muted, 'center', 'bold');
    context.fillStyle = 'rgba(255,255,255,0.2)';
    context.fillRect(x, y + 10, width, 8);
    context.fillStyle = world.state.shotCharge > 0.75 ? '#ff5252' : '#ffd54a';
    context.fillRect(x, y + 10, width * world.state.shotCharge, 8);
  }

  function drawBanner(world) {
    const state = world.state;
    if (state.phase === 'goal') {
      const pulse = 1 + 0.12 * Math.sin((2.8 - state.goalTimer) * 9);
      context.save();
      context.translate(FIELD.width / 2, 300);
      context.scale(pulse, pulse);
      context.fillStyle = 'rgba(8,28,14,0.55)';
      context.beginPath();
      context.roundRect(-260, -58, 520, 116, 18);
      context.fill();
      text('GOAL!', 0, 8, 84, PALETTE.gold, 'center', 'bold');
      text(state.message, 0, 44, 22, PALETTE.text, 'center');
      context.restore();
      return;
    }
    if (state.message !== '' && state.phase === 'play') {
      context.font = `18px ${FONT}`;
      const width = context.measureText(state.message).width + 60;
      context.fillStyle = 'rgba(8,28,14,0.7)';
      context.beginPath();
      context.roundRect((FIELD.width - width) / 2, 92, width, 34, 8);
      context.fill();
      text(state.message, FIELD.width / 2, 116, 18, PALETTE.text, 'center');
    }
  }

  function drawPanel(title, lines, prompt) {
    const width = 640;
    const lineHeight = 32;
    const height = 150 + lines.length * lineHeight + 64;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(x, y, width, height, 16);
    context.fill();
    context.strokeStyle = 'rgba(255,255,255,0.2)';
    context.lineWidth = 1.5;
    context.beginPath();
    context.roundRect(x, y, width, height, 16);
    context.stroke();
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 74, 46, PALETTE.text, 'center', 'bold');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 128 + index * lineHeight, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 34, 23, PALETTE.gold, 'center');
  }

  const TITLE_LINES = [
    'Harbour Reds vs Bay Blues — two 45-minute halves, five a side.',
    'Move with WASD or the arrow keys. Pass with SPACE or X,',
    'shoot with SHIFT or Z (hold to charge), sprint with C,',
    'or click the pitch to pass towards that spot.',
    'Shape the move: pass, press, and mind your stamina.',
    '',
    'Press C for the Harbour Cup — four teams, semi-final and final.',
  ];
  const PAUSED_LINES = ['The match waits for you.', 'Press P or Esc to resume.'];
  const CONTROLS_FOOTER = 'WASD move · SPACE pass · SHIFT shoot · C sprint · P pause';

  /** The cup bracket: both semi-finals, the final, and who lifted it. */
  function drawCup(cup) {
    const tie = (label, fixture) => {
      if (fixture.homeScore === null) return `${label} · ${cupTeamName(fixture.home)} vs ${cupTeamName(fixture.away)}`;
      return `${label} · ${cupTeamName(fixture.home)} ${fixture.homeScore} – ${fixture.awayScore} ${cupTeamName(fixture.away)}`;
    };
    const lines = [
      tie('Semi-final 1', cup.semi1),
      tie('Semi-final 2', cup.semi2),
      cup.final.away === null
        ? 'Final · the semi-final winners meet'
        : tie('Final', cup.final),
    ];
    let prompt;
    if (cup.stage === 'done') {
      lines.push(`Champions: ${cupTeamName(cup.champion)}`);
      lines.push(cup.out ? 'Harbour Reds are out of the cup.' : 'You won the Harbour Cup!');
      prompt = cup.champion === 'reds'
        ? 'Press SPACE or click to lift the trophy'
        : 'Press SPACE or click for the title screen';
    } else {
      lines.push('A drawn tie is replayed.');
      lines.push('Press Esc to leave the cup.');
      prompt = `Press SPACE or click to play ${cup.stage === 'semi1' ? 'the semi-final' : 'the final'}`;
    }
    drawPanel('HARBOUR CUP', lines, prompt);
  }

  /** The trophy screen: a gold cup over the pitch, the final, and the road there. */
  function drawTrophy(world, cup) {
    const state = world.state;
    const cx = FIELD.width / 2;
    // Gold cup: bowl, handles, stem and base.
    context.fillStyle = PALETTE.gold;
    context.beginPath();
    context.moveTo(cx - 62, 168);
    context.lineTo(cx + 62, 168);
    context.lineTo(cx + 46, 246);
    context.lineTo(cx - 46, 246);
    context.closePath();
    context.fill();
    context.strokeStyle = PALETTE.gold;
    context.lineWidth = 9;
    context.beginPath();
    context.arc(cx - 68, 205, 24, Math.PI * 0.4, Math.PI * 1.5);
    context.stroke();
    context.beginPath();
    context.arc(cx + 68, 205, 24, Math.PI * 1.5, Math.PI * 0.6);
    context.stroke();
    context.fillRect(cx - 9, 246, 18, 46);
    context.fillRect(cx - 48, 292, 96, 16);
    context.fillRect(cx - 32, 308, 64, 12);
    // A dark panel behind the wording: the players left standing on the pitch
    // must not cross the title and the scorelines.
    context.fillStyle = 'rgba(8,28,14,0.62)';
    context.beginPath();
    context.roundRect(cx - 330, 344, 660, 260, 18);
    context.fill();
    text('HARBOUR CUP CHAMPIONS', cx, 392, 44, PALETTE.gold, 'center', 'bold');
    const lines = [
      `Final: ${cupTeamName(cup.final.home)} ${cup.final.homeScore} – ${cup.final.awayScore} ${cupTeamName(cup.final.away)}`,
      `Semi-final: ${cupTeamName(cup.semi1.home)} ${cup.semi1.homeScore} – ${cup.semi1.awayScore} ${cupTeamName(cup.semi1.away)}`,
      `Shots ${state.stats.shots} · Passes ${state.stats.passes} · Saves ${state.stats.saves} · Tackles ${state.stats.tackles}`,
    ];
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], cx, 440 + index * 32, 21, PALETTE.muted, 'center');
    }
    text('Press SPACE or click for the cup bracket', cx, 580, 23, PALETTE.gold, 'center');
  }

  /** Paint one frame: the stands and pitch, the players and the ball, then the HUD or a panel. */
  function draw(world, screen, best, now, cup = null) {
    const state = world.state;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    context.fillStyle = PALETTE.stand;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    drawCrowd(state, now);
    drawPitch();
    drawGoal(0);
    drawGoal(1);
    // The controlled player is drawn last, on top of everyone else: when a blue
    // opponent overlaps them, the white ring and triangle must still sit on a
    // visible red shirt, or the marker reads as marking the opponent.
    for (const player of world.players) {
      if (player === state.controlled && screen === SCREEN_PLAY) continue;
      drawPlayer(player, false, world.teamInfo(player.team));
    }
    if (screen === SCREEN_PLAY) drawPlayer(state.controlled, true, world.teamInfo('home'));
    drawBall(world.ball);
    drawParticles(world.particles);
    if (screen === SCREEN_TITLE) {
      TITLE_LINES[5] = best === '' ? 'No match played yet — make it a classic.' : `Last result: ${best}`;
      drawPanel('HARBOUR CUP SOCCER', TITLE_LINES, 'Press SPACE or click to kick off');
      return;
    }
    if (screen === SCREEN_CUP) {
      drawCup(cup);
      return;
    }
    if (screen === SCREEN_TROPHY) {
      drawScoreboard(world);
      drawTrophy(world, cup);
      return;
    }
    drawScoreboard(world);
    drawStaminaBar(world);
    if (screen === SCREEN_PLAY) drawShotBar(world);
    drawBanner(world);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', PAUSED_LINES, 'Press P to resume');
    } else if (screen === SCREEN_HALFTIME) {
      drawPanel('Half-time', [
        `${world.teamInfo('home').name} ${state.scoreHome} – ${state.scoreAway} ${world.teamInfo('away').name}`,
        `The ends swap. The ${world.teamInfo('away').name} kick off the second half.`,
        'The away side presses harder after the break.',
      ], 'Press SPACE for the second half');
    } else if (screen === SCREEN_FULLTIME) {
      const result = world.resultText();
      const prompt = cup !== null && cup.inMatch
        ? 'Press SPACE or click for the cup bracket'
        : 'Press SPACE or click to play again';
      drawPanel('Full time', [
        result,
        `${world.teamInfo('home').name} ${state.scoreHome} – ${state.scoreAway} ${world.teamInfo('away').name}`,
        `Shots ${state.stats.shots} · Passes ${state.stats.passes} · Saves ${state.stats.saves} · Tackles ${state.stats.tackles}`,
        CONTROLS_FOOTER,
      ], prompt);
    }
  }

  /** Convert a point in canvas CSS pixels to logical pitch coordinates. */
  function toLogical(cssX, cssY) {
    const ratio = window.devicePixelRatio || 1;
    return {
      x: (cssX * ratio - view.x) / view.scale,
      y: (cssY * ratio - view.y) / view.scale,
    };
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toLogical };
}
