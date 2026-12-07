// Every tuning number, colour and team fact in one place. The match is played on a fixed
// 1280x720 logical pitch; the renderer scales it to the window, so no rule below depends on
// the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The white lines of the pitch. Goals sit on the left and right edges of this box. */
export const PITCH = { left: 100, right: 1180, top: 92, bottom: 628 };

/** Goal mouth, in pitch coordinates; the crossbar is this high off the ground. */
export const GOAL = { mouthTop: 300, mouthBottom: 420, depth: 26, crossbar: 84 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Real seconds in one half; the clock shows match minutes, 45:00 at the whistle. */
export const HALF_SECONDS = 90;
/** Match minutes shown per real second of play. */
export const MINUTES_PER_SECOND = 45 / HALF_SECONDS;

export const BALL = {
  radius: 9,
  friction: 0.55,
  airFriction: 0.12,
  gravity: 1500,
  bounce: 0.55,
  /** Fastest a dribbled ball may travel while glued to its carrier. */
  dribbleSpeed: 300,
};

export const PLAYER = {
  radius: 15,
  /** Base running speed, pixels per second, before stamina and difficulty. */
  speed: 215,
  sprintMultiplier: 1.38,
  /** Dribbling slows a carrier a little: the ball is ahead of the feet. */
  dribbleMultiplier: 0.86,
  goalkeeperSpeed: 235,
  /** Seconds a player cannot tackle again after a steal or a missed lunge. */
  tackleCooldown: 1.1,
  /** How close a player must be to trap a loose ball. */
  trapRadius: 24,
  /** How close a defender must be to take the ball off a carrier. */
  tackleRadius: 30,
  staminaDrain: 26,
  staminaRegen: 13,
  staminaRegenMoving: 8,
};

export const PASS = {
  /** A pass below this speed is a tap to feet; above it the ball rolls on. */
  minSpeed: 300,
  maxSpeed: 640,
  /** The ball hops a little on a pass, so it reads as travelling, not sliding. */
  hop: 130,
};

export const SHOT = {
  minSpeed: 420,
  maxSpeed: 980,
  /** Seconds of holding to reach a full charge. */
  chargeSeconds: 0.9,
  /** A full-charge shot climbs this high; a tap stays along the ground. */
  maxRise: 520,
};

/**
 * The four Harbour Cup teams. A match is always played as two sides, home and away;
 * the cup picks which team fills each side (`world.setFixture`), so the same match
 * engine plays a semi-final against Cliff Greens and a final against Bay Blues or
 * Quay Purples. The quick match is always Harbour Reds (home) against Bay Blues.
 */
export const CUP_TEAMS = {
  reds: {
    key: 'reds',
    name: 'Harbour Reds',
    short: 'HAR',
    shirt: '#d7263d',
    shorts: '#ffffff',
    trim: '#ffffff',
  },
  blues: {
    key: 'blues',
    name: 'Bay Blues',
    short: 'BAY',
    shirt: '#1d5fb8',
    shorts: '#0d2f5e',
    trim: '#ffffff',
  },
  greens: {
    key: 'greens',
    name: 'Cliff Greens',
    short: 'CLI',
    shirt: '#1e8e4a',
    shorts: '#ffffff',
    trim: '#ffffff',
  },
  purples: {
    key: 'purples',
    name: 'Quay Purples',
    short: 'QUA',
    shirt: '#7b2fbe',
    shorts: '#ffffff',
    trim: '#ffffff',
  },
};

/**
 * Formation spots, as fractions of the pitch from the team's own goal line (x) and from the
 * top touchline (y): goalkeeper, two defenders, one midfielder, one forward. The attack
 * direction flips each half, so the same fractions serve both ends.
 */
export const FORMATION = [
  { role: 'GK', x: 0.045, y: 0.5 },
  { role: 'DF', x: 0.22, y: 0.28 },
  { role: 'DF', x: 0.22, y: 0.72 },
  { role: 'MF', x: 0.45, y: 0.5 },
  { role: 'FW', x: 0.66, y: 0.5 },
];

export const PALETTE = {
  backdrop: '#0d2b16',
  stand: '#123722',
  pitchLight: '#3da33d',
  pitchDark: '#359635',
  line: '#f4f8f4',
  text: '#f4f8f4',
  muted: '#cfe3d2',
  panel: 'rgba(8, 28, 14, 0.88)',
  gold: '#ffd54a',
  red: '#ff5252',
  crowd: ['#f2c94c', '#e5534b', '#4fc3f7', '#ffffff', '#ff9f43', '#9b59b6', '#2ecc71'],
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result (win/draw/loss and score) is kept between visits (this browser only). */
export const BEST_KEY = 'harbour-cup-soccer.best';
