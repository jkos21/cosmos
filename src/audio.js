/**
 * Zero-asset, physics-driven procedural Web Audio synthesizer for space-demo.
 *
 * Maps ΛCDM cosmology, multi-scale spatial zoom (Mpc -> kpc -> pc -> AU),
 * multi-wavelength filter bands (Optical / Infrared / X-Ray / Dark Matter),
 * and solar nursery evolution into continuous, click-free procedural acoustics.
 *
 * Zero DOM dependencies at module scope and zero heap allocations in the
 * per-frame update path.
 */

const TAU_FAST = 0.04;
const TAU_MEDIUM = 0.09;
const TAU_SLOW = 0.16;
const TAU_FADE_OUT = 0.065;
const SUSPEND_DELAY_MS = 320;
const CHIME_COOLDOWN_S = 4.0;
const POP3_IGNITION_U = 0.215;

// Harmonic pitches (D-major/modal open voicing spanning Mpc -> kpc -> AU)
const NOTE_D1 = 36.71;
const NOTE_A1 = 55.0;
const NOTE_D2 = 73.42;
const NOTE_A2 = 110.0;
const NOTE_E3 = 164.81;
const NOTE_D3 = 146.83;
const NOTE_A3 = 220.0;
const NOTE_FS4 = 369.99;
const NOTE_A4 = 440.0;
const NOTE_E5 = 659.25;
const NOTE_D5 = 587.33;
const NOTE_FS5 = 739.99;

// Camera log-distance anchors matching src/camera.js
const LOG_DIST_COSMIC = Math.log(82.0);
const LOG_DIST_GALAXY = Math.log(1.92);
const LOG_DIST_NURSERY = Math.log(0.0055);

function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function smoothstep(edge0, edge1, x) {
  if (edge1 === edge0) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function setParamSmooth(audioParam, value, now, tau) {
  if (
    audioParam &&
    typeof audioParam.setTargetAtTime === 'function' &&
    Number.isFinite(value) &&
    Number.isFinite(now) &&
    Number.isFinite(tau) &&
    tau > 0
  ) {
    audioParam.setTargetAtTime(value, now, tau);
  }
}

function createMulberry32(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Create a seamless 4-second looped pink/velvet noise buffer.
 */
function buildNoiseBuffer(ctx) {
  const sampleRate = Math.max(8000, finiteOr(ctx.sampleRate, 48000));
  const durationSec = 4.0;
  const length = Math.max(1024, Math.floor(sampleRate * durationSec));
  const fadeSamples = Math.min(Math.floor(length * 0.08), Math.floor(sampleRate * 0.2));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    const rng = createMulberry32(ch === 0 ? 0x2c1b3c6d : 0x297a2d39);

    // Paul Kellet refined pink noise filter
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;

    // Warm-up passes to remove initial transient
    const total = length + fadeSamples;
    const extra = new Float32Array(fadeSamples);

    for (let i = 0; i < total; i++) {
      const white = rng() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
      const sample = clamp(pink, -0.98, 0.98);

      if (i < length) {
        data[i] = sample;
      } else {
        extra[i - length] = sample;
      }
    }

    // Equal-power crossfade tail into head for a click-free loop seam
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const wHead = Math.sin(t * Math.PI * 0.5);
      const wTail = Math.cos(t * Math.PI * 0.5);
      data[i] = data[i] * wHead + extra[i] * wTail;
    }
  }

  return buffer;
}

/**
 * Create a lush, non-metallic 2.6-second stereo velvet-noise impulse response.
 */
function buildReverbImpulse(ctx) {
  const sampleRate = Math.max(8000, finiteOr(ctx.sampleRate, 48000));
  const durationSec = 2.6;
  const length = Math.max(1024, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  const cellSize = Math.max(8, Math.floor(sampleRate / 1800));
  const attackSamples = Math.max(1, Math.floor(sampleRate * 0.018));

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    const rng = createMulberry32(ch === 0 ? 0x9e3779b9 : 0x85ebca6b);

    // Sparse velvet-noise impulses
    for (let base = 0; base < length; base += cellSize) {
      const offset = Math.min(length - 1, base + Math.floor(rng() * cellSize));
      const sign = rng() < 0.5 ? -1 : 1;
      const t = offset / length;
      const attack = offset < attackSamples ? offset / attackSamples : 1.0;
      const decay = 0.68 * Math.exp(-t * 3.1) + 0.32 * Math.exp(-t * 7.5);
      data[offset] = sign * attack * decay * 0.62;
    }

    // Gentle two-pass one-pole low-pass for warm cosmic tail (non-metallic)
    let lp = 0;
    const alpha = 0.24;
    for (let i = 0; i < length; i++) {
      lp += alpha * (data[i] - lp);
      data[i] = lp;
    }
    lp = 0;
    for (let i = 0; i < length; i++) {
      lp += alpha * (data[i] - lp);
      data[i] = lp * 1.45;
    }
  }

  return buffer;
}

/**
 * Pure, deterministic, zero-allocation mapping from astrophysical/camera state
 * to continuous procedural audio synthesizer targets.
 *
 * @param {object} params
 * @param {object|null} [out] Optional pre-allocated target object to mutate in place.
 * @returns {object} Acoustic target parameters (all finite and clamped).
 */
export function computeAudioTargets(params, out = null) {
  const target = out || {};
  const p = params && typeof params === 'object' ? params : null;

  const u = clamp01(finiteOr(p ? p.u : undefined, 0));
  const tGyr = clamp(finiteOr(p ? p.tGyr : undefined, 0), 0, 13.787);
  const a = clamp(finiteOr(p ? p.a : undefined, 1e-4), 1e-8, 10);
  const aVis = clamp(finiteOr(p ? p.aVis : undefined, 0.1), 0.01, 10);
  const webGrowth = clamp01(finiteOr(p ? p.webGrowth : undefined, 0));
  const tCmbK = clamp(finiteOr(p ? p.tCmbK : undefined, 2.7255), 1, 1e6);
  const sfr = clamp01(finiteOr(p ? p.sfr : undefined, 0));
  const logDist = clamp(finiteOr(p ? p.logDist : undefined, LOG_DIST_COSMIC), -9, 6);
  const zoomFactor = clamp01(finiteOr(p ? p.zoomFactor : undefined, 0));
  const nurseryZoomFactor = clamp01(finiteOr(p ? p.nurseryZoomFactor : undefined, 0));
  const zoomVelocity = clamp(finiteOr(p ? p.zoomVelocity : undefined, 0), -12, 12);
  const yawVelocity = clamp(finiteOr(p ? p.yawVelocity : undefined, 0), -12, 12);
  const scrubVelocity = clamp(finiteOr(p ? p.scrubVelocity : undefined, 0), -20, 20);
  const agnStrength = clamp(finiteOr(p ? p.agnStrength : undefined, 1.0), 0.2, 2.5);
  const starFormation = clamp(finiteOr(p ? p.starFormation : undefined, 1.0), 0.2, 2.5);

  const rawTCollapse = clamp(finiteOr(p ? p.tCollapse : undefined, 8.8), 0, 13.787);
  const rawTIgnite = clamp(finiteOr(p ? p.tIgnite : undefined, 9.15), 0, 13.787);
  const rawTGaps = clamp(finiteOr(p ? p.tGaps : undefined, 9.48), 0, 13.787);
  const rawTMature = clamp(finiteOr(p ? p.tMature : undefined, 9.95), 0, 13.787);

  const tCollapse = rawTCollapse;
  const tIgnite = Math.max(tCollapse + 0.02, rawTIgnite);
  const tGaps = Math.max(tIgnite + 0.02, rawTGaps);
  const tMature = Math.max(tGaps + 0.02, rawTMature);

  const playing = Boolean(p && p.playing);
  const isScrubbing = Boolean(p && p.isScrubbing);
  const reducedMotion = Boolean(p && p.reducedMotion);

  // Layer 6: safely normalize wavelength band weights [wOpt, wIR, wXR, wDM]
  const bw = p && p.bandWeights;
  let wOpt = bw && bw.length >= 1 ? Math.max(0, finiteOr(bw[0], 0)) : 1;
  let wIR = bw && bw.length >= 2 ? Math.max(0, finiteOr(bw[1], 0)) : 0;
  let wXR = bw && bw.length >= 3 ? Math.max(0, finiteOr(bw[2], 0)) : 0;
  let wDM = bw && bw.length >= 4 ? Math.max(0, finiteOr(bw[3], 0)) : 0;
  const wSum = wOpt + wIR + wXR + wDM;
  if (wSum > 1e-6) {
    const inv = 1 / wSum;
    wOpt *= inv;
    wIR *= inv;
    wXR *= inv;
    wDM *= inv;
  } else {
    wOpt = 1;
    wIR = 0;
    wXR = 0;
    wDM = 0;
  }

  const irWarmth = clamp01(wIR);
  const xrayPresence = clamp01(wXR);
  const dmSubBoost = clamp01(wDM);
  const baryonicMask = clamp01(1 - 0.88 * dmSubBoost);

  // Spatial scale weights (Mpc -> kpc -> AU)
  const webWeight = clamp01(1 - zoomFactor);
  const galaxyWeight = clamp01(zoomFactor * (1 - nurseryZoomFactor));
  const nurseryWeight = clamp01(nurseryZoomFactor);

  // Layer 1: Primordial BAO Plasma Acoustics (u in [0, 0.14])
  const baoProgress = clamp01(u / 0.14);
  const baoFade = 1 - smoothstep(0.025, 0.145, u);
  const cmbRecombBump =
    smoothstep(0.015, 0.085, u) * (1 - smoothstep(0.085, 0.135, u));
  const cmbThermalLift =
    u < 0.14 ? 0.04 * smoothstep(1200, 4500, tCmbK) : 0;
  const baoGain = clamp(
    0.32 * baoFade * (1 - 0.35 * dmSubBoost) +
      (0.04 * cmbRecombBump + cmbThermalLift) * (0.5 + 0.5 * baryonicMask) * baoFade,
    0,
    0.42
  );
  const aRedshiftShift = clamp01(Math.log10(Math.max(1e-6, a) / 1e-6) / 4.2);
  const baoFundamentalHz = clamp(
    68.0 - 24.0 * baoProgress - 6.0 * aRedshiftShift - 3.5 * clamp01(aVis - 0.1),
    32,
    72
  );
  const baoFormantHz = clamp(
    520.0 - 300.0 * baoProgress + 180.0 * xrayPresence - 90.0 * irWarmth,
    120,
    820
  );
  const baoFormantQ = clamp(
    2.8 + 1.8 * cmbRecombBump + 2.2 * xrayPresence - 0.6 * irWarmth,
    0.8,
    7.5
  );
  const baoRippleHz = clamp(1.8 - 1.3 * baoProgress, 0.35, 2.2);

  // Dark Ages hushed gravitational potential sub-bass hum (u in [0.12, 0.20])
  const darkAgesEnv =
    smoothstep(0.085, 0.135, u) * (1 - smoothstep(0.185, 0.29, u));
  const darkAgesSubGain = clamp(
    (0.175 * darkAgesEnv + 0.085 * dmSubBoost * smoothstep(0.08, 0.25, u)) *
      (1 - 0.35 * nurseryWeight),
    0,
    0.32
  );

  // Layer 2: Multi-Scale Gravitational & Harmonic Pad
  const webStructure = 0.42 + 0.58 * webGrowth;
  const webDroneGain = clamp(
    (0.19 * webWeight * webStructure +
      0.08 * dmSubBoost * (0.45 + 0.55 * webWeight) +
      0.045 * darkAgesEnv) *
      (1 - 0.55 * baoFade),
    0,
    0.34
  );

  const galaxyPadGain = clamp(
    (0.185 * galaxyWeight * (1 - 0.35 * baoFade) +
      0.04 * webWeight * smoothstep(0.22, 0.7, webGrowth)) *
      (0.45 + 0.55 * baryonicMask) *
      (0.76 + 0.24 * clamp(starFormation, 0.4, 1.6)),
    0,
    0.30
  );
  const galaxyFilterHz = clamp(
    (250 +
      510 * clamp01(starFormation / 1.4) +
      170 * sfr +
      300 * xrayPresence -
      140 * irWarmth) *
      (0.55 + 0.45 * baryonicMask),
    140,
    1800
  );

  const nurseryMaturity = smoothstep(tCollapse, tMature, tGyr);
  const nurseryGapOpen = smoothstep(tIgnite, tGaps, tGyr);
  const nurseryChoirGain = clamp(
    nurseryWeight *
      (0.065 + 0.175 * nurseryMaturity + 0.045 * nurseryGapOpen) *
      (0.35 + 0.65 * baryonicMask),
    0,
    0.32
  );
  const nurseryFilterHz = clamp(
    (195 +
      1650 * (0.35 * nurseryGapOpen + 0.65 * nurseryMaturity) +
      420 * xrayPresence -
      260 * irWarmth) *
      (0.45 + 0.55 * baryonicMask),
    150,
    3200
  );

  // Layer 3: Pop III Ignition & Starburst Shimmer
  const pop3Peak =
    smoothstep(0.16, 0.23, u) * (1 - smoothstep(0.30, 0.48, u));
  const sfrDrive = sfr * clamp(starFormation / 1.15, 0.3, 1.5);
  const pop3Gain = clamp(
    (0.18 * pop3Peak + 0.065 * sfrDrive * smoothstep(0.17, 0.32, u)) *
      baryonicMask *
      (0.85 + 0.25 * xrayPresence),
    0,
    0.28
  );
  const pop3FilterHz = clamp(
    920 + 1800 * pop3Peak + 700 * sfrDrive + 900 * xrayPresence - 450 * irWarmth,
    420,
    4600
  );

  // Layer 4: Cosmic Noon Quasar / AGN & Herbig–Haro Protostellar Jets
  const agnEnv =
    smoothstep(0.6, 2.5, tGyr) *
    (1 - 0.72 * smoothstep(4.5, 11.0, tGyr)) *
    agnStrength;
  const quasarScaleBoost = 0.65 + 0.55 * galaxyWeight + 0.1 * nurseryWeight;
  const quasarBandBoost = clamp(
    1.0 + 0.75 * xrayPresence - 0.35 * dmSubBoost - 0.12 * irWarmth,
    0.35,
    1.9
  );
  const quasarGain = clamp(
    0.135 * agnEnv * quasarScaleBoost * quasarBandBoost,
    0,
    0.32
  );
  const quasarFilterHz = clamp(
    380 + 520 * clamp01(agnEnv) + 460 * xrayPresence - 120 * irWarmth,
    220,
    2200
  );
  const quasarFilterQ = clamp(
    2.4 + 3.2 * xrayPresence + 1.1 * clamp01(agnEnv) - 0.7 * irWarmth,
    0.9,
    8.5
  );
  const quasarLfoHz = clamp(
    0.55 + 1.85 * clamp01(agnEnv) + 2.4 * xrayPresence,
    0.25,
    6.5
  );

  const hhActive = smoothstep(0.25, 0.65, nurseryZoomFactor);
  const hhEnv =
    smoothstep(tCollapse, tIgnite, tGyr) *
    (1 - smoothstep(tIgnite + 0.08, tGaps + 0.2, tGyr));
  const hhJetGain = clamp(
    0.16 * hhActive * hhEnv * (1.0 + 0.55 * xrayPresence) * (0.45 + 0.55 * baryonicMask),
    0,
    0.28
  );

  // Layer 5: Logarithmic Zoom & Scrub Spatial Airflow
  let baseAirflowHz;
  if (logDist >= LOG_DIST_GALAXY) {
    const t = clamp01(
      (LOG_DIST_COSMIC - logDist) / (LOG_DIST_COSMIC - LOG_DIST_GALAXY)
    );
    baseAirflowHz = 140.0 * Math.pow(480.0 / 140.0, t);
  } else {
    const t = clamp01(
      (LOG_DIST_GALAXY - logDist) / (LOG_DIST_GALAXY - LOG_DIST_NURSERY)
    );
    baseAirflowHz = 480.0 * Math.pow(1350.0 / 480.0, t);
  }
  const airflowFilterHz = clamp(
    baseAirflowHz * (1.0 + 0.25 * xrayPresence - 0.18 * irWarmth),
    95,
    2200
  );
  const motionDrive = clamp01(
    Math.abs(zoomVelocity) * 0.42 +
      Math.abs(yawVelocity) * 0.22 +
      Math.abs(scrubVelocity) * 1.15
  );
  const scrubFloor = isScrubbing ? 0.02 : 0;
  const airflowGain = clamp(
    0.145 * Math.tanh(motionDrive * 1.35) + scrubFloor,
    0,
    0.22
  );
  const panLimit = reducedMotion ? 0.1 : 0.42;
  const airflowPan = clamp(
    Math.tanh(yawVelocity * 0.55) * panLimit,
    -panLimit,
    panLimit
  );

  // Reverb balance & master envelope
  const reverbWet = clamp(
    0.62 * webWeight +
      0.44 * galaxyWeight +
      0.34 * nurseryWeight +
      0.08 * baoFade +
      0.06 * darkAgesEnv -
      0.06 * nurseryMaturity * nurseryWeight,
    0.22,
    0.78
  );
  const reverbDry = clamp(1.0 - 0.42 * reverbWet, 0.45, 0.92);
  const masterGain = clamp(
    0.42 + (playing ? 0.04 : 0) - (reducedMotion ? 0.04 : 0),
    0.28,
    0.65
  );

  // Mutate target object in place (zero allocations when `out` is supplied)
  target.masterGain = masterGain;
  target.baoGain = baoGain;
  target.baoFundamentalHz = baoFundamentalHz;
  target.baoFormantHz = baoFormantHz;
  target.baoFormantQ = baoFormantQ;
  target.baoRippleHz = baoRippleHz;
  target.darkAgesSubGain = darkAgesSubGain;
  target.webDroneGain = webDroneGain;
  target.webRootHz = NOTE_D1;
  target.webFifthHz = NOTE_A1;
  target.galaxyPadGain = galaxyPadGain;
  target.galaxyFilterHz = galaxyFilterHz;
  target.nurseryChoirGain = nurseryChoirGain;
  target.nurseryFilterHz = nurseryFilterHz;
  target.pop3Gain = pop3Gain;
  target.pop3FilterHz = pop3FilterHz;
  target.quasarGain = quasarGain;
  target.quasarFilterHz = quasarFilterHz;
  target.quasarFilterQ = quasarFilterQ;
  target.quasarLfoHz = quasarLfoHz;
  target.hhJetGain = hhJetGain;
  target.airflowGain = airflowGain;
  target.airflowFilterHz = airflowFilterHz;
  target.airflowPan = airflowPan;
  target.reverbWet = reverbWet;
  target.reverbDry = reverbDry;
  target.dmSubBoost = dmSubBoost;
  target.irWarmth = irWarmth;
  target.xrayPresence = xrayPresence;

  return target;
}

/**
 * Lazy, race-safe, click-free procedural Web Audio engine for space-demo.
 */
export class CosmicAudioEngine {
  constructor({ reducedMotion = false } = {}) {
    this._reducedMotion = Boolean(reducedMotion);
    this._enabled = false;
    this._hidden = false;
    this._disposed = false;
    this._toggleSeq = 0;
    this._suspendTimer = null;

    this._ctx = null;
    this._nodes = null;
    this._targets = computeAudioTargets({ reducedMotion: this._reducedMotion });

    // Ignition chime crossing detection
    this._prevU = null;
    this._prevTGyr = null;
    this._timeSinceChime = CHIME_COOLDOWN_S;
    this._lastChimeCtxTime = -Infinity;
  }

  get enabled() {
    return this._enabled;
  }

  get state() {
    if (this._disposed) return 'closed';
    if (!this._ctx) return 'uninitialized';
    return this._ctx.state || 'suspended';
  }

  _clearSuspendTimer() {
    if (this._suspendTimer !== null) {
      clearTimeout(this._suspendTimer);
      this._suspendTimer = null;
    }
  }

  _ensureContextAndGraph() {
    if (this._ctx && this._nodes) return true;
    const AudioCtx =
      typeof globalThis !== 'undefined'
        ? globalThis.AudioContext || globalThis.webkitAudioContext
        : null;
    if (typeof AudioCtx !== 'function') {
      return false;
    }

    let ctx;
    try {
      ctx = new AudioCtx();
    } catch {
      return false;
    }

    const noiseBuffer = buildNoiseBuffer(ctx);
    const reverbImpulse = buildReverbImpulse(ctx);

    // Master output bus with soft limiter
    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;

    const compressor = ctx.createDynamicsCompressor();
    if (compressor.threshold) compressor.threshold.value = -18;
    if (compressor.knee) compressor.knee.value = 18;
    if (compressor.ratio) compressor.ratio.value = 3.5;
    if (compressor.attack) compressor.attack.value = 0.025;
    if (compressor.release) compressor.release.value = 0.24;

    const dryBus = ctx.createGain();
    dryBus.gain.value = this._targets.reverbDry;

    const wetBus = ctx.createGain();
    wetBus.gain.value = this._targets.reverbWet;

    const convolver = ctx.createConvolver();
    convolver.buffer = reverbImpulse;

    const wetReturn = ctx.createGain();
    wetReturn.gain.value = 0.9;

    dryBus.connect(compressor);
    wetBus.connect(convolver);
    convolver.connect(wetReturn);
    wetReturn.connect(compressor);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    // Layer 1: Primordial BAO plasma acoustics
    const baoGain = ctx.createGain();
    baoGain.gain.value = 0;
    const baoModGain = ctx.createGain();
    baoModGain.gain.value = 1.0;

    const baoSubOsc = ctx.createOscillator();
    baoSubOsc.type = 'sine';
    baoSubOsc.frequency.value = this._targets.baoFundamentalHz;
    const baoSubMix = ctx.createGain();
    baoSubMix.gain.value = 0.55;
    baoSubOsc.connect(baoSubMix);
    baoSubMix.connect(baoGain);

    const baoNoiseSrc = ctx.createBufferSource();
    baoNoiseSrc.buffer = noiseBuffer;
    baoNoiseSrc.loop = true;
    const baoFormantFilter = ctx.createBiquadFilter();
    baoFormantFilter.type = 'bandpass';
    baoFormantFilter.frequency.value = this._targets.baoFormantHz;
    baoFormantFilter.Q.value = this._targets.baoFormantQ;
    const baoNoiseMix = ctx.createGain();
    baoNoiseMix.gain.value = 0.85;
    baoNoiseSrc.connect(baoFormantFilter);
    baoFormantFilter.connect(baoNoiseMix);
    baoNoiseMix.connect(baoGain);

    const baoLfo = ctx.createOscillator();
    baoLfo.type = 'sine';
    baoLfo.frequency.value = this._targets.baoRippleHz;
    const baoLfoDepth = ctx.createGain();
    baoLfoDepth.gain.value = 0.16;
    baoLfo.connect(baoLfoDepth);
    baoLfoDepth.connect(baoModGain.gain);

    baoGain.connect(baoModGain);
    baoModGain.connect(dryBus);
    baoModGain.connect(wetBus);

    // Dark Ages sub-bass potential hum
    const darkSubOsc = ctx.createOscillator();
    darkSubOsc.type = 'sine';
    darkSubOsc.frequency.value = NOTE_D1;
    const darkSubGain = ctx.createGain();
    darkSubGain.gain.value = 0;
    darkSubOsc.connect(darkSubGain);
    darkSubGain.connect(dryBus);
    darkSubGain.connect(wetBus);

    // Layer 2a: Cosmic Web cathedral fifth (D1 / A1)
    const webFilter = ctx.createBiquadFilter();
    webFilter.type = 'lowpass';
    webFilter.frequency.value = 210;
    webFilter.Q.value = 0.9;
    const webGain = ctx.createGain();
    webGain.gain.value = 0;

    const webRootOsc = ctx.createOscillator();
    webRootOsc.type = 'sine';
    webRootOsc.frequency.value = NOTE_D1;
    const webRootDetuneOsc = ctx.createOscillator();
    webRootDetuneOsc.type = 'triangle';
    webRootDetuneOsc.frequency.value = NOTE_D1 + 0.12;
    const webRootDetuneMix = ctx.createGain();
    webRootDetuneMix.gain.value = 0.24;
    const webFifthOsc = ctx.createOscillator();
    webFifthOsc.type = 'triangle';
    webFifthOsc.frequency.value = NOTE_A1;
    const webFifthMix = ctx.createGain();
    webFifthMix.gain.value = 0.36;

    webRootOsc.connect(webFilter);
    webRootDetuneOsc.connect(webRootDetuneMix);
    webRootDetuneMix.connect(webFilter);
    webFifthOsc.connect(webFifthMix);
    webFifthMix.connect(webFilter);
    webFilter.connect(webGain);
    webGain.connect(dryBus);
    webGain.connect(wetBus);

    // Layer 2b: Single Galaxy harmonic pad (D2 / A2 / E3)
    const galaxyFilter = ctx.createBiquadFilter();
    galaxyFilter.type = 'lowpass';
    galaxyFilter.frequency.value = this._targets.galaxyFilterHz;
    galaxyFilter.Q.value = 0.85;
    const galaxyGain = ctx.createGain();
    galaxyGain.gain.value = 0;

    const galOsc1 = ctx.createOscillator();
    galOsc1.type = 'triangle';
    galOsc1.frequency.value = NOTE_D2;
    const galOsc2 = ctx.createOscillator();
    galOsc2.type = 'sawtooth';
    galOsc2.frequency.value = NOTE_A2 + 0.18;
    const galOsc2Mix = ctx.createGain();
    galOsc2Mix.gain.value = 0.22;
    const galOsc3 = ctx.createOscillator();
    galOsc3.type = 'sine';
    galOsc3.frequency.value = NOTE_E3 - 0.15;
    const galOsc3Mix = ctx.createGain();
    galOsc3Mix.gain.value = 0.32;

    galOsc1.connect(galaxyFilter);
    galOsc2.connect(galOsc2Mix);
    galOsc2Mix.connect(galaxyFilter);
    galOsc3.connect(galOsc3Mix);
    galOsc3Mix.connect(galaxyFilter);
    galaxyFilter.connect(galaxyGain);
    galaxyGain.connect(dryBus);
    galaxyGain.connect(wetBus);

    // Layer 2c: Solar Nursery Keplerian choir (D3 / A3 / F#4)
    const nurseryFilter = ctx.createBiquadFilter();
    nurseryFilter.type = 'lowpass';
    nurseryFilter.frequency.value = this._targets.nurseryFilterHz;
    nurseryFilter.Q.value = 1.0;
    const nurseryGain = ctx.createGain();
    nurseryGain.gain.value = 0;

    const nurOsc1 = ctx.createOscillator();
    nurOsc1.type = 'sine';
    nurOsc1.frequency.value = NOTE_D3;
    const nurOsc2 = ctx.createOscillator();
    nurOsc2.type = 'triangle';
    nurOsc2.frequency.value = NOTE_A3 + 0.14;
    const nurOsc2Mix = ctx.createGain();
    nurOsc2Mix.gain.value = 0.32;
    const nurOsc3 = ctx.createOscillator();
    nurOsc3.type = 'sine';
    nurOsc3.frequency.value = NOTE_FS4 - 0.16;
    const nurOsc3Mix = ctx.createGain();
    nurOsc3Mix.gain.value = 0.28;

    nurOsc1.connect(nurseryFilter);
    nurOsc2.connect(nurOsc2Mix);
    nurOsc2Mix.connect(nurseryFilter);
    nurOsc3.connect(nurOsc3Mix);
    nurOsc3Mix.connect(nurseryFilter);
    nurseryFilter.connect(nurseryGain);
    nurseryGain.connect(dryBus);
    nurseryGain.connect(wetBus);

    // Layer 3: Pop III ignition & starburst shimmer (A4 / E5)
    const pop3Filter = ctx.createBiquadFilter();
    pop3Filter.type = 'lowpass';
    pop3Filter.frequency.value = this._targets.pop3FilterHz;
    pop3Filter.Q.value = 1.2;
    const pop3Gain = ctx.createGain();
    pop3Gain.gain.value = 0;

    const pop3OscA = ctx.createOscillator();
    pop3OscA.type = 'sine';
    pop3OscA.frequency.value = NOTE_A4;
    const pop3OscB = ctx.createOscillator();
    pop3OscB.type = 'triangle';
    pop3OscB.frequency.value = NOTE_E5 + 0.45;
    const pop3OscBMix = ctx.createGain();
    pop3OscBMix.gain.value = 0.3;

    pop3OscA.connect(pop3Filter);
    pop3OscB.connect(pop3OscBMix);
    pop3OscBMix.connect(pop3Filter);
    pop3Filter.connect(pop3Gain);
    pop3Gain.connect(dryBus);
    pop3Gain.connect(wetBus);

    // Layer 4a: Cosmic Noon Quasar / AGN resonant bandpass noise + LFO
    const quasarNoiseSrc = ctx.createBufferSource();
    quasarNoiseSrc.buffer = noiseBuffer;
    quasarNoiseSrc.loop = true;
    const quasarFilter = ctx.createBiquadFilter();
    quasarFilter.type = 'bandpass';
    quasarFilter.frequency.value = this._targets.quasarFilterHz;
    quasarFilter.Q.value = this._targets.quasarFilterQ;
    const quasarGain = ctx.createGain();
    quasarGain.gain.value = 0;
    const quasarModGain = ctx.createGain();
    quasarModGain.gain.value = 1.0;

    const quasarLfo = ctx.createOscillator();
    quasarLfo.type = 'sine';
    quasarLfo.frequency.value = this._targets.quasarLfoHz;
    const quasarLfoDepth = ctx.createGain();
    quasarLfoDepth.gain.value = 0.28;
    quasarLfo.connect(quasarLfoDepth);
    quasarLfoDepth.connect(quasarModGain.gain);

    quasarNoiseSrc.connect(quasarFilter);
    quasarFilter.connect(quasarGain);
    quasarGain.connect(quasarModGain);
    quasarModGain.connect(dryBus);
    quasarModGain.connect(wetBus);

    // Layer 4b: Herbig–Haro protostellar bipolar jet noise
    const hhNoiseSrc = ctx.createBufferSource();
    hhNoiseSrc.buffer = noiseBuffer;
    hhNoiseSrc.loop = true;
    const hhFilter = ctx.createBiquadFilter();
    hhFilter.type = 'bandpass';
    hhFilter.frequency.value = 680;
    hhFilter.Q.value = 2.6;
    const hhGain = ctx.createGain();
    hhGain.gain.value = 0;
    hhNoiseSrc.connect(hhFilter);
    hhFilter.connect(hhGain);
    hhGain.connect(dryBus);
    hhGain.connect(wetBus);

    // Layer 5: Spatial zoom / scrub airflow + stereo panner
    const airflowNoiseSrc = ctx.createBufferSource();
    airflowNoiseSrc.buffer = noiseBuffer;
    airflowNoiseSrc.loop = true;
    const airflowFilter = ctx.createBiquadFilter();
    airflowFilter.type = 'bandpass';
    airflowFilter.frequency.value = this._targets.airflowFilterHz;
    airflowFilter.Q.value = 1.1;
    const airflowGain = ctx.createGain();
    airflowGain.gain.value = 0;
    const airflowPanner =
      typeof ctx.createStereoPanner === 'function'
        ? ctx.createStereoPanner()
        : ctx.createGain();
    if (airflowPanner.pan) {
      airflowPanner.pan.value = this._targets.airflowPan;
    }

    airflowNoiseSrc.connect(airflowFilter);
    airflowFilter.connect(airflowGain);
    airflowGain.connect(airflowPanner);
    airflowPanner.connect(dryBus);
    airflowPanner.connect(wetBus);

    // Start all continuous sources
    const sources = [
      baoSubOsc,
      baoNoiseSrc,
      baoLfo,
      darkSubOsc,
      webRootOsc,
      webRootDetuneOsc,
      webFifthOsc,
      galOsc1,
      galOsc2,
      galOsc3,
      nurOsc1,
      nurOsc2,
      nurOsc3,
      pop3OscA,
      pop3OscB,
      quasarNoiseSrc,
      quasarLfo,
      hhNoiseSrc,
      airflowNoiseSrc,
    ];
    for (let i = 0; i < sources.length; i++) {
      sources[i].start(0);
    }

    this._ctx = ctx;
    this._nodes = {
      masterGain,
      compressor,
      dryBus,
      wetBus,
      convolver,
      wetReturn,
      baoGain,
      baoModGain,
      baoSubOsc,
      baoFormantFilter,
      baoLfo,
      darkSubOsc,
      darkSubGain,
      webFilter,
      webGain,
      webRootOsc,
      webRootDetuneOsc,
      webFifthOsc,
      galaxyFilter,
      galaxyGain,
      nurseryFilter,
      nurseryGain,
      pop3Filter,
      pop3Gain,
      quasarFilter,
      quasarGain,
      quasarLfo,
      hhFilter,
      hhGain,
      airflowFilter,
      airflowGain,
      airflowPanner,
      sources,
    };

    return true;
  }

  _scheduleSuspend(seq) {
    this._clearSuspendTimer();
    this._suspendTimer = setTimeout(() => {
      this._suspendTimer = null;
      if (seq !== this._toggleSeq || this._disposed || !this._ctx) return;
      if ((!this._enabled || this._hidden) && this._ctx.state === 'running') {
        const res = this._ctx.suspend();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      }
    }, SUSPEND_DELAY_MS);
  }

  async setEnabled(nextEnabled) {
    if (this._disposed) return false;
    const want = Boolean(nextEnabled);
    const seq = ++this._toggleSeq;
    this._clearSuspendTimer();

    if (!want) {
      this._enabled = false;
      if (this._ctx && this._nodes) {
        setParamSmooth(
          this._nodes.masterGain.gain,
          0,
          this._ctx.currentTime,
          TAU_FADE_OUT
        );
        if (this._ctx.state === 'running') {
          this._scheduleSuspend(seq);
        }
      }
      return false;
    }

    this._enabled = true;
    if (!this._ensureContextAndGraph()) {
      this._enabled = false;
      return false;
    }

    if (this._hidden) {
      return this._enabled;
    }

    try {
      await this._ctx.resume();
    } catch {
      if (seq === this._toggleSeq) {
        this._enabled = false;
      }
      return false;
    }

    if (seq !== this._toggleSeq || !this._enabled || this._hidden || this._disposed) {
      return this._enabled;
    }

    setParamSmooth(
      this._nodes.masterGain.gain,
      this._targets.masterGain,
      this._ctx.currentTime,
      TAU_SLOW
    );
    return true;
  }

  async toggle() {
    return this.setEnabled(!this._enabled);
  }

  handleVisibilityChange(isHidden) {
    this._hidden = Boolean(isHidden);
    if (this._disposed || !this._enabled || !this._ctx || !this._nodes) return;

    const seq = ++this._toggleSeq;
    this._clearSuspendTimer();

    if (this._hidden) {
      setParamSmooth(
        this._nodes.masterGain.gain,
        0,
        this._ctx.currentTime,
        TAU_FADE_OUT
      );
      if (this._ctx.state === 'running') {
        this._scheduleSuspend(seq);
      }
      return;
    }

    const res = this._ctx.resume();
    const fadeIn = () => {
      if (seq !== this._toggleSeq || !this._enabled || this._hidden || this._disposed) {
        return;
      }
      if (!this._ctx || !this._nodes) return;
      setParamSmooth(
        this._nodes.masterGain.gain,
        this._targets.masterGain,
        this._ctx.currentTime,
        TAU_SLOW
      );
    };
    if (res && typeof res.then === 'function') {
      res.then(fadeIn, () => {});
    } else {
      fadeIn();
    }
  }

  _triggerIgnitionChime(isNursery) {
    const ctx = this._ctx;
    const nodes = this._nodes;
    if (!ctx || !nodes || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    if (!Number.isFinite(now)) return;

    const rootHz = isNursery ? NOTE_D5 : NOTE_A4;
    const fifthHz = isNursery ? NOTE_FS5 : NOTE_E5;

    const chimeGain = ctx.createGain();
    chimeGain.gain.value = 0;

    const oscRoot = ctx.createOscillator();
    oscRoot.type = 'sine';
    oscRoot.frequency.value = rootHz;

    const oscHarm = ctx.createOscillator();
    oscHarm.type = 'triangle';
    oscHarm.frequency.value = fifthHz;

    const harmMix = ctx.createGain();
    harmMix.gain.value = 0.38;

    oscRoot.connect(chimeGain);
    oscHarm.connect(harmMix);
    harmMix.connect(chimeGain);
    chimeGain.connect(nodes.wetBus);

    // Gentle zero-click harmonic bell envelope (peak <= 0.045)
    const peak = 0.036;
    setParamSmooth(chimeGain.gain, peak, now, 0.045);
    setParamSmooth(chimeGain.gain, 0, now + 0.14, 0.62);

    const stopAt = now + 2.8;
    oscRoot.start(now);
    oscHarm.start(now);

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      try {
        oscRoot.disconnect();
        oscHarm.disconnect();
        harmMix.disconnect();
        chimeGain.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
    };
    oscRoot.onended = cleanup;

    oscRoot.stop(stopAt);
    oscHarm.stop(stopAt);
  }

  update(params, dt = 0.016) {
    const p = params && typeof params === 'object' ? params : null;
    if (p && typeof p.reducedMotion === 'boolean') {
      this._reducedMotion = p.reducedMotion;
    }

    // Always update targets in place so diagnostics remain live even when muted
    const t = computeAudioTargets(p, this._targets);

    const safeDt = clamp(finiteOr(dt, 0.016), 0, 1.0);
    this._timeSinceChime += safeDt;

    const u = clamp01(finiteOr(p ? p.u : undefined, 0));
    const tGyr = clamp(finiteOr(p ? p.tGyr : undefined, 0), 0, 13.787);
    const tIgnite = clamp(finiteOr(p ? p.tIgnite : undefined, 9.15), 0, 13.787);
    const nurseryZoomFactor = clamp01(finiteOr(p ? p.nurseryZoomFactor : undefined, 0));
    const playing = Boolean(p && p.playing);
    const isScrubbing = Boolean(p && p.isScrubbing);

    const prevU = this._prevU;
    const prevTGyr = this._prevTGyr;
    this._prevU = u;
    this._prevTGyr = tGyr;

    if (!this._enabled || this._hidden || this._disposed) return;
    const ctx = this._ctx;
    const n = this._nodes;
    if (!ctx || !n || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    if (!Number.isFinite(now)) return;

    // Master & reverb bus
    setParamSmooth(n.masterGain.gain, t.masterGain, now, TAU_SLOW);
    setParamSmooth(n.dryBus.gain, t.reverbDry, now, TAU_SLOW);
    setParamSmooth(n.wetBus.gain, t.reverbWet, now, TAU_SLOW);

    // Layer 1: BAO plasma
    setParamSmooth(n.baoGain.gain, t.baoGain, now, TAU_MEDIUM);
    setParamSmooth(n.baoSubOsc.frequency, t.baoFundamentalHz, now, TAU_SLOW);
    setParamSmooth(n.baoFormantFilter.frequency, t.baoFormantHz, now, TAU_MEDIUM);
    setParamSmooth(n.baoFormantFilter.Q, t.baoFormantQ, now, TAU_MEDIUM);
    setParamSmooth(n.baoLfo.frequency, t.baoRippleHz, now, TAU_SLOW);

    // Dark Ages sub
    setParamSmooth(n.darkSubGain.gain, t.darkAgesSubGain, now, TAU_SLOW);

    // Layer 2: Multi-scale gravitational & harmonic pad
    const webCutoff = clamp(210 - 65 * t.irWarmth + 90 * t.xrayPresence, 110, 380);
    setParamSmooth(n.webFilter.frequency, webCutoff, now, TAU_SLOW);
    setParamSmooth(n.webGain.gain, t.webDroneGain, now, TAU_SLOW);
    setParamSmooth(n.webRootOsc.frequency, t.webRootHz, now, TAU_SLOW);
    setParamSmooth(n.webRootDetuneOsc.frequency, t.webRootHz + 0.12, now, TAU_SLOW);
    setParamSmooth(n.webFifthOsc.frequency, t.webFifthHz, now, TAU_SLOW);

    setParamSmooth(n.galaxyGain.gain, t.galaxyPadGain, now, TAU_SLOW);
    setParamSmooth(n.galaxyFilter.frequency, t.galaxyFilterHz, now, TAU_MEDIUM);

    setParamSmooth(n.nurseryGain.gain, t.nurseryChoirGain, now, TAU_SLOW);
    setParamSmooth(n.nurseryFilter.frequency, t.nurseryFilterHz, now, TAU_MEDIUM);

    // Layer 3: Pop III ignition & starburst shimmer
    setParamSmooth(n.pop3Gain.gain, t.pop3Gain, now, TAU_MEDIUM);
    setParamSmooth(n.pop3Filter.frequency, t.pop3FilterHz, now, TAU_MEDIUM);

    // Layer 4: Quasar / AGN & Herbig–Haro bipolar jet
    setParamSmooth(n.quasarGain.gain, t.quasarGain, now, TAU_MEDIUM);
    setParamSmooth(n.quasarFilter.frequency, t.quasarFilterHz, now, TAU_MEDIUM);
    setParamSmooth(n.quasarFilter.Q, t.quasarFilterQ, now, TAU_MEDIUM);
    setParamSmooth(n.quasarLfo.frequency, t.quasarLfoHz, now, TAU_SLOW);

    const hhCutoff = clamp(680 + 280 * t.xrayPresence - 140 * t.irWarmth, 320, 1400);
    setParamSmooth(n.hhFilter.frequency, hhCutoff, now, TAU_MEDIUM);
    setParamSmooth(n.hhGain.gain, t.hhJetGain, now, TAU_MEDIUM);

    // Layer 5: Spatial zoom / scrub airflow
    setParamSmooth(n.airflowGain.gain, t.airflowGain, now, TAU_FAST);
    setParamSmooth(n.airflowFilter.frequency, t.airflowFilterHz, now, TAU_FAST);
    if (n.airflowPanner && n.airflowPanner.pan) {
      setParamSmooth(n.airflowPanner.pan, t.airflowPan, now, TAU_FAST);
    }

    // Ignition chime crossing detection (strictly forward during playback).
    // Prefer AudioContext wall clock when advancing; fall back to accumulated dt if frozen.
    const ctxElapsed = now - this._lastChimeCtxTime;
    const cooldownElapsed =
      this._lastChimeCtxTime === -Infinity ||
      (ctxElapsed > 0
        ? ctxElapsed >= CHIME_COOLDOWN_S
        : this._timeSinceChime >= CHIME_COOLDOWN_S);

    if (playing && !isScrubbing && cooldownElapsed) {
      const crossedPop3 =
        prevU !== null &&
        prevU < POP3_IGNITION_U &&
        u >= POP3_IGNITION_U &&
        u - prevU < 0.08;
      const crossedNursery =
        prevTGyr !== null &&
        prevTGyr < tIgnite &&
        tGyr >= tIgnite &&
        tGyr - prevTGyr < 0.6 &&
        nurseryZoomFactor > 0.3;

      if (crossedPop3 || crossedNursery) {
        this._timeSinceChime = 0;
        this._lastChimeCtxTime = now;
        this._triggerIgnitionChime(crossedNursery && !crossedPop3);
      }
    }
  }

  getDiagnostics() {
    const masterGainValue =
      this._nodes && this._nodes.masterGain && this._nodes.masterGain.gain
        ? finiteOr(this._nodes.masterGain.gain.value, 0)
        : 0;
    return {
      enabled: this.enabled,
      state: this.state,
      masterGainValue,
      targets: { ...this._targets },
    };
  }

  dispose() {
    this._toggleSeq++;
    this._clearSuspendTimer();
    this._enabled = false;
    this._disposed = true;

    const nodes = this._nodes;
    const ctx = this._ctx;
    this._nodes = null;
    this._ctx = null;

    if (nodes && nodes.sources) {
      for (let i = 0; i < nodes.sources.length; i++) {
        try {
          nodes.sources[i].stop();
        } catch {
          // Ignore already stopped sources
        }
      }
    }

    if (ctx && ctx.state !== 'closed' && typeof ctx.close === 'function') {
      const res = ctx.close();
      if (res && typeof res.catch === 'function') {
        res.catch(() => {});
      }
    }
  }
}
