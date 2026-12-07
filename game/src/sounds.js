// Every sound the game makes, built from WebAudio oscillators and one noise buffer made in
// code: no audio files, no network. The context is created on the first user gesture; every
// call is guarded, so a browser that refuses audio simply plays silent.

export function createSounds() {
  let context = null;
  let noiseBuffer = null;

  function ensureContext() {
    if (context !== null) return context;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      context = new AudioContext();
      const length = context.sampleRate;
      noiseBuffer = context.createBuffer(1, length, context.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let index = 0; index < length; index += 1) data[index] = Math.random() * 2 - 1;
    } catch {
      context = null;
    }
    return context;
  }

  /** Call from a real gesture (a key press or a click) so the browser lets sound start. */
  function unlock() {
    const ctx = ensureContext();
    if (ctx !== null && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  /** A short tone that slides from one frequency to another. */
  function tone(type, fromHz, toHz, seconds, gainValue, when = 0) {
    const ctx = ensureContext();
    if (ctx === null) return;
    try {
      const start = ctx.currentTime + when;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(fromHz, start);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, toHz), start + seconds);
      gain.gain.setValueAtTime(gainValue, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(start);
      oscillator.stop(start + seconds + 0.02);
    } catch {
      // Sound is garnish: a failure here never stops the match.
    }
  }

  /** Filtered noise for a given time: the crowd, a thud, a whistle's breath. */
  function noise(seconds, filterHz, gainValue, when = 0) {
    const ctx = ensureContext();
    if (ctx === null || noiseBuffer === null) return;
    try {
      const start = ctx.currentTime + when;
      const source = ctx.createBufferSource();
      source.buffer = noiseBuffer;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = filterHz;
      filter.Q.value = 0.8;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(gainValue, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start(start);
      source.stop(start + seconds + 0.02);
    } catch {
      // Sound is garnish: a failure here never stops the match.
    }
  }

  return {
    unlock,
    /** The boot of a pass: a soft, low thump. */
    kick() {
      tone('sine', 170, 55, 0.12, 0.5);
      noise(0.08, 300, 0.25);
    },
    /** A pass leaving the foot: a lighter tap. */
    pass() {
      tone('sine', 220, 90, 0.09, 0.3);
    },
    /** A shot: a sharper crack that rises with the charge. */
    shoot(charge) {
      tone('sine', 150 + charge * 120, 50, 0.14, 0.55);
      noise(0.1, 900 + charge * 900, 0.3);
    },
    /** The ball bouncing on the turf. */
    bounce() {
      tone('sine', 120, 60, 0.07, 0.2);
    },
    /** A tackle: a dull shoulder thud. */
    tackle() {
      noise(0.12, 220, 0.4);
    },
    /** The referee's whistle: two rising blasts, then a long one for full time. */
    whistle(blasts = 2) {
      for (let index = 0; index < blasts; index += 1) {
        tone('square', 2150, 2350, 0.16, 0.12, index * 0.22);
        noise(0.16, 2400, 0.06, index * 0.22);
      }
    },
    longWhistle() {
      tone('square', 2150, 2400, 0.7, 0.12);
      tone('square', 2150, 2400, 0.7, 0.12, 0.85);
      tone('square', 2150, 2400, 1.1, 0.12, 1.7);
    },
    /** The crowd erupts: noise swells, then a little rising cheer on top. */
    cheer() {
      noise(1.8, 700, 0.5);
      noise(1.4, 1400, 0.25, 0.1);
      tone('sine', 520, 780, 0.5, 0.1, 0.05);
      tone('sine', 660, 990, 0.5, 0.08, 0.12);
    },
    /** A save: a gasp, then a low thud. */
    save() {
      noise(0.5, 500, 0.3);
      tone('sine', 140, 55, 0.16, 0.45, 0.05);
    },
    /** A menu tap. */
    click() {
      tone('sine', 660, 520, 0.06, 0.18);
    },
  };
}
