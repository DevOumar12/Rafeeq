/**
 * Zero-dependency Web Audio synthesizer for Six (سيس) board game sound effects.
 * Works 100% offline inside the PWA with crisp tactile feedback on iOS & Android.
 */

const SFX_MUTED_KEY = 'rafeek_six_sfx_muted_v1';

let sharedCtx: AudioContext | null = null;
let sfxMuted = (() => {
  try {
    return localStorage.getItem(SFX_MUTED_KEY) === '1';
  } catch {
    return false;
  }
})();

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCtx || sharedCtx.state === 'closed') {
    sharedCtx = new AudioCtx();
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

/** Call inside any user tap/pointerdown to unlock iOS Safari & Android Chrome audio */
export function unlockGameAudio(): void {
  if (sfxMuted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
}

export function isGameSfxMuted(): boolean {
  return sfxMuted;
}

export function setGameSfxMuted(muted: boolean): void {
  sfxMuted = muted;
  try {
    localStorage.setItem(SFX_MUTED_KEY, muted ? '1' : '0');
  } catch {
    // ignore
  }
  if (!muted) {
    unlockGameAudio();
  }
}

function playTone(params: {
  freq: number;
  endFreq?: number;
  duration: number;
  delay?: number;
  type?: OscillatorType;
  volume?: number;
}): void {
  if (sfxMuted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime + (params.delay ?? 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = params.type ?? 'sine';
  osc.frequency.setValueAtTime(params.freq, now);
  if (params.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, params.endFreq), now + params.duration);
  }

  const vol = params.volume ?? 0.16;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(vol, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + params.duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + params.duration + 0.02);
}

/** Subtle wooden dice-cup rattle tick while shaking */
export function playCupShakeSound(): void {
  if (sfxMuted) return;
  const base = 240 + Math.random() * 140;
  playTone({ freq: base, endFreq: base * 0.65, duration: 0.045, type: 'triangle', volume: 0.11 });
  playTone({
    freq: base * 1.45,
    endFreq: base * 0.9,
    duration: 0.035,
    delay: 0.028,
    type: 'square',
    volume: 0.04,
  });
}

/** Crisp 3-dice tumble sound; adds a sparkling chime if a 6 (سيس!) was rolled */
export function playDiceRollSound(hasSix: boolean): void {
  if (sfxMuted) return;
  // 3 rapid dice clacks
  playTone({ freq: 380, endFreq: 210, duration: 0.055, delay: 0, type: 'triangle', volume: 0.15 });
  playTone({ freq: 470, endFreq: 260, duration: 0.055, delay: 0.065, type: 'triangle', volume: 0.16 });
  playTone({ freq: 560, endFreq: 310, duration: 0.065, delay: 0.13, type: 'triangle', volume: 0.17 });

  if (hasSix) {
    // Sparkling "Six!" chime
    playTone({ freq: 659.25, duration: 0.14, delay: 0.18, type: 'sine', volume: 0.16 }); // E5
    playTone({ freq: 880, duration: 0.18, delay: 0.26, type: 'sine', volume: 0.18 }); // A5
    playTone({ freq: 1174.66, duration: 0.24, delay: 0.34, type: 'sine', volume: 0.15 }); // D6
  }
}

/** Crisp wooden board-piece step sound when moving a token */
export function playTokenMoveSound(): void {
  if (sfxMuted) return;
  playTone({ freq: 520, endFreq: 760, duration: 0.08, type: 'sine', volume: 0.18 });
  playTone({ freq: 320, endFreq: 180, duration: 0.06, delay: 0.02, type: 'triangle', volume: 0.12 });
}

/** Bright upbeat two-note pop when a token enters the board from base */
export function playTokenEnterSound(): void {
  if (sfxMuted) return;
  playTone({ freq: 440, endFreq: 554.37, duration: 0.09, delay: 0, type: 'sine', volume: 0.17 });
  playTone({ freq: 659.25, endFreq: 880, duration: 0.14, delay: 0.07, type: 'sine', volume: 0.19 });
}

/** Dramatic capture/knockout sound when capturing an opponent's piece */
export function playCaptureSound(): void {
  if (sfxMuted) return;
  playTone({ freq: 620, endFreq: 160, duration: 0.18, delay: 0, type: 'sawtooth', volume: 0.14 });
  playTone({ freq: 190, endFreq: 75, duration: 0.22, delay: 0.08, type: 'triangle', volume: 0.22 });
  playTone({ freq: 880, duration: 0.16, delay: 0.18, type: 'sine', volume: 0.15 });
}

/** Warm ascending arpeggio when a piece reaches Home Finish (progress === 56) */
export function playHomeReachSound(): void {
  if (sfxMuted) return;
  const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
  notes.forEach((freq, idx) => {
    playTone({
      freq,
      duration: idx === notes.length - 1 ? 0.32 : 0.14,
      delay: idx * 0.075,
      type: 'sine',
      volume: 0.17,
    });
  });
}

/** Joyful victory fanfare when a player wins the match! */
export function playWinFanfareSound(): void {
  if (sfxMuted) return;
  // Rising triumphant melody: C5 -> E5 -> G5 -> C6 -> G5 -> C6 (chord)
  const melody: { freq: number; delay: number; duration: number; vol?: number }[] = [
    { freq: 523.25, delay: 0.0, duration: 0.14, vol: 0.18 }, // C5
    { freq: 659.25, delay: 0.12, duration: 0.14, vol: 0.18 }, // E5
    { freq: 783.99, delay: 0.24, duration: 0.14, vol: 0.19 }, // G5
    { freq: 1046.5, delay: 0.36, duration: 0.26, vol: 0.21 }, // C6
    { freq: 783.99, delay: 0.56, duration: 0.12, vol: 0.16 }, // G5
    // Final triumphant C-major chord
    { freq: 523.25, delay: 0.7, duration: 0.65, vol: 0.14 }, // C5
    { freq: 659.25, delay: 0.7, duration: 0.65, vol: 0.14 }, // E5
    { freq: 783.99, delay: 0.7, duration: 0.65, vol: 0.14 }, // G5
    { freq: 1046.5, delay: 0.7, duration: 0.72, vol: 0.2 }, // C6
  ];

  for (const n of melody) {
    playTone({
      freq: n.freq,
      duration: n.duration,
      delay: n.delay,
      type: 'triangle',
      volume: n.vol ?? 0.18,
    });
    // Add subtle harmonic shimmer
    playTone({
      freq: n.freq * 2,
      duration: n.duration * 0.85,
      delay: n.delay,
      type: 'sine',
      volume: (n.vol ?? 0.18) * 0.28,
    });
  }
}
