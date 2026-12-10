/**
 * Realistic physical-modeling Web Audio engine for Six (سيس).
 * Synthesizes authentic wooden board knocks, acrylic dice bounces, hollow cup rattles,
 * acoustic marimba/harp plucks, and celebratory applause — 100% offline in the PWA.
 */

const SFX_MUTED_KEY = 'rafeek_six_sfx_muted_v1';

let sharedCtx: AudioContext | null = null;
let cachedNoiseBuffer: AudioBuffer | null = null;
let cachedReverbNode: ConvolverNode | null = null;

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
    cachedNoiseBuffer = null;
    cachedReverbNode = null;
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

/** Pre-generated 1.5s white noise buffer for realistic percussive transients & applause */
function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return cachedNoiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 1.5);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  cachedNoiseBuffer = buffer;
  return buffer;
}

/** Subtle short room-acoustics convolver so sounds feel like a real room, not dry beeps */
function getRoomReverb(ctx: AudioContext): ConvolverNode {
  if (cachedReverbNode) return cachedReverbNode;
  const duration = 0.45;
  const length = Math.floor(ctx.sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const channelData = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const decay = Math.pow(1 - i / length, 3.2);
      channelData[i] = (Math.random() * 2 - 1) * decay * 0.35;
    }
  }
  const convolver = ctx.createConvolver();
  convolver.buffer = impulse;
  const wetGain = ctx.createGain();
  wetGain.gain.value = 0.22;
  convolver.connect(wetGain);
  wetGain.connect(ctx.destination);
  cachedReverbNode = convolver;
  return convolver;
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

/** Realistic filtered noise burst (surface impact transient, clack, or clap) */
function playNoiseBurst(params: {
  ctx: AudioContext;
  time: number;
  duration: number;
  filterFreq: number;
  filterQ?: number;
  filterType?: BiquadFilterType;
  volume: number;
  attack?: number;
  useReverb?: boolean;
}): void {
  const { ctx, time, duration, filterFreq, volume } = params;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = params.filterType ?? 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, time);
  filter.Q.setValueAtTime(params.filterQ ?? 2.5, time);

  const gain = ctx.createGain();
  const attack = params.attack ?? 0.002;
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(volume, time + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  if (params.useReverb) {
    gain.connect(getRoomReverb(ctx));
  }

  // Randomize offset in noise buffer so every impact sounds naturally unique
  const maxOffset = Math.max(0, src.buffer.duration - duration - 0.05);
  const offset = Math.random() * maxOffset;
  src.start(time, offset, duration + 0.02);
}

/** Realistic wooden knock (layered surface click + hollow wooden board resonance) */
function playWoodKnock(params: {
  ctx: AudioContext;
  time: number;
  pitchScale?: number;
  volume?: number;
  hollow?: boolean;
}): void {
  const { ctx, time } = params;
  const scale = params.pitchScale ?? 1;
  const vol = params.volume ?? 0.28;

  // 1. Crisp physical surface contact click
  playNoiseBurst({
    ctx,
    time,
    duration: 0.022,
    filterFreq: 1850 * scale,
    filterQ: 2.2,
    volume: vol * 0.9,
    attack: 0.001,
    useReverb: true,
  });

  // 2. Primary wooden body resonance (short damped knock)
  const osc1 = ctx.createOscillator();
  const g1 = ctx.createGain();
  osc1.type = 'sine';
  osc1.frequency.setValueAtTime((params.hollow ? 310 : 410) * scale, time);
  osc1.frequency.exponentialRampToValueAtTime((params.hollow ? 185 : 240) * scale, time + 0.055);
  g1.gain.setValueAtTime(0.0001, time);
  g1.gain.linearRampToValueAtTime(vol * 0.75, time + 0.002);
  g1.gain.exponentialRampToValueAtTime(0.0001, time + 0.065);
  osc1.connect(g1);
  g1.connect(ctx.destination);
  g1.connect(getRoomReverb(ctx));
  osc1.start(time);
  osc1.stop(time + 0.075);

  // 3. Secondary woody overtone (~2.4x fundamental)
  const osc2 = ctx.createOscillator();
  const g2 = ctx.createGain();
  osc2.type = 'triangle';
  osc2.frequency.setValueAtTime(920 * scale, time);
  osc2.frequency.exponentialRampToValueAtTime(640 * scale, time + 0.032);
  g2.gain.setValueAtTime(0.0001, time);
  g2.gain.linearRampToValueAtTime(vol * 0.25, time + 0.0015);
  g2.gain.exponentialRampToValueAtTime(0.0001, time + 0.038);
  osc2.connect(g2);
  g2.connect(ctx.destination);
  osc2.start(time);
  osc2.stop(time + 0.045);
}

/** Realistic hard acrylic/ivory die bounce clack on wood */
function playDieClack(ctx: AudioContext, time: number, intensity: number): void {
  const jitter = 0.88 + Math.random() * 0.28;
  // High crisp acrylic tap
  playNoiseBurst({
    ctx,
    time,
    duration: 0.014,
    filterFreq: 3100 * jitter,
    filterQ: 3.8,
    volume: 0.24 * intensity,
    attack: 0.0008,
    useReverb: true,
  });
  // Tight mid-high body click
  playNoiseBurst({
    ctx,
    time,
    duration: 0.02,
    filterFreq: 1350 * jitter,
    filterQ: 4.5,
    volume: 0.18 * intensity,
    attack: 0.001,
  });
  // Subtle wood table resonance underneath
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(480 * jitter, time);
  osc.frequency.exponentialRampToValueAtTime(220 * jitter, time + 0.028);
  g.gain.setValueAtTime(0.0001, time);
  g.gain.linearRampToValueAtTime(0.11 * intensity, time + 0.0015);
  g.gain.exponentialRampToValueAtTime(0.0001, time + 0.032);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(time);
  osc.stop(time + 0.038);
}

/** Warm acoustic marimba / kalimba note (soft mallet strike + natural woody overtones) */
function playAcousticMalletNote(params: {
  ctx: AudioContext;
  time: number;
  freq: number;
  duration: number;
  volume: number;
}): void {
  const { ctx, time, freq, duration, volume } = params;

  // Soft mallet strike transient
  playNoiseBurst({
    ctx,
    time,
    duration: 0.012,
    filterFreq: Math.min(4500, freq * 3.5),
    filterQ: 2.0,
    volume: volume * 0.35,
    attack: 0.001,
  });

  // Fundamental (warm sine)
  const f1 = ctx.createOscillator();
  const g1 = ctx.createGain();
  f1.type = 'sine';
  f1.frequency.setValueAtTime(freq, time);
  g1.gain.setValueAtTime(0.0001, time);
  g1.gain.linearRampToValueAtTime(volume, time + 0.005);
  g1.gain.exponentialRampToValueAtTime(0.0001, time + duration);
  f1.connect(g1);
  g1.connect(ctx.destination);
  g1.connect(getRoomReverb(ctx));
  f1.start(time);
  f1.stop(time + duration + 0.03);

  // 4th harmonic (classic marimba woody resonance, decays faster than fundamental)
  const f4 = ctx.createOscillator();
  const g4 = ctx.createGain();
  f4.type = 'sine';
  f4.frequency.setValueAtTime(freq * 3.98, time);
  g4.gain.setValueAtTime(0.0001, time);
  g4.gain.linearRampToValueAtTime(volume * 0.22, time + 0.003);
  g4.gain.exponentialRampToValueAtTime(0.0001, time + Math.min(0.14, duration * 0.35));
  f4.connect(g4);
  g4.connect(ctx.destination);
  f4.start(time);
  f4.stop(time + Math.min(0.16, duration * 0.4));
}

/** Realistic hollow leather/wood dice cup rattle while shaking */
export function playCupShakeSound(): void {
  if (sfxMuted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  // 3 rapid dice hits inside a hollow cup cavity
  const hits = [0, 0.032 + Math.random() * 0.015, 0.072 + Math.random() * 0.018];
  hits.forEach((offset, idx) => {
    const t = now + offset;
    const jitter = 0.9 + Math.random() * 0.25;
    playNoiseBurst({
      ctx,
      time: t,
      duration: 0.018,
      filterFreq: 1650 * jitter,
      filterQ: 3.2,
      volume: idx === 1 ? 0.16 : 0.12,
      attack: 0.001,
    });
    // Cup cavity thump
    playNoiseBurst({
      ctx,
      time: t,
      duration: 0.028,
      filterFreq: 480 * jitter,
      filterQ: 4.0,
      volume: 0.1,
      attack: 0.002,
    });
  });
}

/** Realistic 3 dice tumbling & bouncing on a wooden table; warm marimba sparkle on 6 (سيس!) */
export function playDiceRollSound(hasSix: boolean): void {
  if (sfxMuted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Physics-inspired bounce schedule for 3 dice settling on wood
  const bounces: [number, number][] = [
    [0.0, 0.95],
    [0.038, 0.85],
    [0.072, 0.9],
    [0.118, 0.68],
    [0.155, 0.6],
    [0.198, 0.46],
    [0.242, 0.34],
    [0.295, 0.22],
    [0.345, 0.14],
  ];

  for (const [offset, intensity] of bounces) {
    playDieClack(ctx, now + offset + Math.random() * 0.008, intensity);
  }

  if (hasSix) {
    // Classy warm wooden marimba flourish for rolling 6 (سيس!)
    playAcousticMalletNote({ ctx, time: now + 0.26, freq: 587.33, duration: 0.28, volume: 0.18 }); // D5
    playAcousticMalletNote({ ctx, time: now + 0.34, freq: 880.0, duration: 0.38, volume: 0.2 }); // A5
    playAcousticMalletNote({ ctx, time: now + 0.43, freq: 1174.66, duration: 0.48, volume: 0.18 }); // D6
  }
}

/** Realistic wooden board-game piece landing knock */
export function playTokenMoveSound(): void {
  if (sfxMuted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const pitch = 0.94 + Math.random() * 0.12;

  // Subtle finger-slide lift + crisp wooden pawn tap on board
  playNoiseBurst({
    ctx,
    time: now,
    duration: 0.018,
    filterFreq: 950,
    filterQ: 1.5,
    volume: 0.05,
    attack: 0.004,
  });
  playWoodKnock({ ctx, time: now + 0.018, pitchScale: pitch, volume: 0.3, hollow: true });
}

/** Crisp wooden placement + warm upbeat marimba double-tap when entering the board */
export function playTokenEnterSound(): void {
  if (sfxMuted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  playWoodKnock({ ctx, time: now, pitchScale: 1.12, volume: 0.3, hollow: true });
  playAcousticMalletNote({ ctx, time: now + 0.04, freq: 523.25, duration: 0.22, volume: 0.16 }); // C5
  playAcousticMalletNote({ ctx, time: now + 0.11, freq: 783.99, duration: 0.32, volume: 0.18 }); // G5
}

/** Realistic heavy wooden collision + piece knocked off the board */
export function playCaptureSound(): void {
  if (sfxMuted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Heavy wooden slam
  playWoodKnock({ ctx, time: now, pitchScale: 0.72, volume: 0.42, hollow: true });
  // Low impact thump
  const thump = ctx.createOscillator();
  const tg = ctx.createGain();
  thump.type = 'sine';
  thump.frequency.setValueAtTime(165, now);
  thump.frequency.exponentialRampToValueAtTime(52, now + 0.14);
  tg.gain.setValueAtTime(0.0001, now);
  tg.gain.linearRampToValueAtTime(0.32, now + 0.004);
  tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
  thump.connect(tg);
  tg.connect(ctx.destination);
  thump.start(now);
  thump.stop(now + 0.18);

  // Knocked piece tumbling off the board (3 quick wood clacks)
  playWoodKnock({ ctx, time: now + 0.09, pitchScale: 1.25, volume: 0.2 });
  playWoodKnock({ ctx, time: now + 0.16, pitchScale: 1.38, volume: 0.14 });
  playWoodKnock({ ctx, time: now + 0.22, pitchScale: 1.5, volume: 0.09 });
}

/** Warm acoustic harp/marimba chord when a piece reaches Home Finish */
export function playHomeReachSound(): void {
  if (sfxMuted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  playWoodKnock({ ctx, time: now, pitchScale: 1.15, volume: 0.24, hollow: true });
  const chord = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
  chord.forEach((freq, idx) => {
    playAcousticMalletNote({
      ctx,
      time: now + 0.04 + idx * 0.075,
      freq,
      duration: 0.42 + idx * 0.06,
      volume: 0.17,
    });
  });
}

/** Realistic celebratory applause + warm acoustic victory fanfare! */
export function playWinFanfareSound(): void {
  if (sfxMuted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;

  // 1. Warm acoustic marimba/harp triumphant melody
  const melody: { freq: number; delay: number; duration: number; vol: number }[] = [
    { freq: 523.25, delay: 0.0, duration: 0.32, vol: 0.2 }, // C5
    { freq: 659.25, delay: 0.12, duration: 0.32, vol: 0.2 }, // E5
    { freq: 783.99, delay: 0.24, duration: 0.34, vol: 0.22 }, // G5
    { freq: 1046.5, delay: 0.38, duration: 0.55, vol: 0.24 }, // C6
    { freq: 783.99, delay: 0.56, duration: 0.26, vol: 0.18 }, // G5
    // Final rich warm C-major9 chord
    { freq: 523.25, delay: 0.72, duration: 1.1, vol: 0.16 }, // C5
    { freq: 659.25, delay: 0.74, duration: 1.1, vol: 0.16 }, // E5
    { freq: 783.99, delay: 0.76, duration: 1.1, vol: 0.16 }, // G5
    { freq: 1046.5, delay: 0.78, duration: 1.2, vol: 0.22 }, // C6
    { freq: 1174.66, delay: 0.82, duration: 1.1, vol: 0.12 }, // D6 shimmer
  ];

  for (const n of melody) {
    playAcousticMalletNote({
      ctx,
      time: now + n.delay,
      freq: n.freq,
      duration: n.duration,
      volume: n.vol,
    });
  }

  // 2. Realistic celebratory clapping / applause layer (staggered palm claps with swell)
  const clapCount = 34;
  for (let i = 0; i < clapCount; i++) {
    const progress = i / clapCount;
    const t = now + 0.18 + progress * 1.9 + (Math.random() - 0.5) * 0.06;
    // Natural applause envelope: swells in, holds, fades out
    const env =
      progress < 0.2 ? progress / 0.2 : progress > 0.72 ? (1 - progress) / 0.28 : 1;
    const freq = 950 + Math.random() * 1100;
    playNoiseBurst({
      ctx,
      time: Math.max(now, t),
      duration: 0.032 + Math.random() * 0.02,
      filterFreq: freq,
      filterQ: 1.8 + Math.random() * 1.4,
      volume: (0.075 + Math.random() * 0.055) * env,
      attack: 0.002,
      useReverb: true,
    });
  }
}
