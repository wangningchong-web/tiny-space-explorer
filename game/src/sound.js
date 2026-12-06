// Tiny synthesized sound effects: short oscillator blips for scans, charting, docking and hits.
// No audio files, nothing loaded. The AudioContext is created lazily on the first sound (which
// only ever follows a key press or click), and every failure is swallowed — the game never needs
// sound to run.

export function createSound() {
  let context = null;

  function ensureContext() {
    if (context !== null) return context;
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      context = new AudioCtor();
    } catch {
      context = null;
    }
    return context;
  }

  /** One short tone: frequency in Hz, length in seconds, a gentle fade so it never clicks. */
  function tone(frequency, seconds, type = 'sine', volume = 0.12, delay = 0) {
    const ctx = ensureContext();
    if (ctx === null) return;
    try {
      if (ctx.state === 'suspended') ctx.resume();
      const start = ctx.currentTime + delay;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(volume, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(start);
      oscillator.stop(start + seconds);
    } catch {
      // Sound is decoration: a refused context must never break the game.
    }
  }

  return {
    scanStart() {
      tone(520, 0.12, 'sine', 0.1);
      tone(780, 0.14, 'sine', 0.08, 0.09);
    },
    charted() {
      tone(660, 0.14, 'triangle', 0.12);
      tone(880, 0.16, 'triangle', 0.12, 0.1);
      tone(1320, 0.22, 'triangle', 0.1, 0.2);
    },
    docked() {
      tone(330, 0.12, 'square', 0.06);
      tone(440, 0.16, 'square', 0.06, 0.1);
    },
    hit() {
      tone(140, 0.2, 'sawtooth', 0.14);
      tone(90, 0.26, 'sawtooth', 0.1, 0.05);
    },
    salvaged() {
      tone(990, 0.12, 'triangle', 0.1);
      tone(1175, 0.18, 'triangle', 0.1, 0.1);
    },
    win() {
      tone(523, 0.16, 'triangle', 0.12);
      tone(659, 0.16, 'triangle', 0.12, 0.14);
      tone(784, 0.16, 'triangle', 0.12, 0.28);
      tone(1047, 0.34, 'triangle', 0.12, 0.42);
    },
    lose() {
      tone(392, 0.2, 'triangle', 0.12);
      tone(311, 0.2, 'triangle', 0.12, 0.16);
      tone(233, 0.36, 'triangle', 0.12, 0.32);
    },
  };
}
