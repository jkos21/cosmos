/**
 * Exact flat ΛCDM cosmology integrator (Planck 2018 parameters),
 * piecewise monotonic time-slider mapping, linear growth factor D(a),
 * Madau-Dickinson cosmic star formation history, and epoch metadata.
 */

export const T_UNIVERSE_GYR = 13.787;
export const H0_INV_GYR = 14.51; // 1 / (67.4 km/s/Mpc) in Gyr
const OMEGA_R = 9.2e-5;
const OMEGA_M = 0.315;
const OMEGA_L = 0.685;
const T_CMB_0 = 2.7255;

export const TIME_KNOTS = [
  { u: 0.0, tGyr: 0.0, label: 'Big Bang', shortTime: '0 s', edge: 'start' },
  { u: 0.1, tGyr: 0.00038, label: 'CMB', shortTime: '380 kyr', minor: true },
  { u: 0.22, tGyr: 0.15, label: 'First Stars', shortTime: '150 Myr' },
  { u: 0.38, tGyr: 1.0, label: 'Cosmic Web', shortTime: '1 Gyr', minor: true },
  { u: 0.58, tGyr: 3.5, label: 'Cosmic Noon', shortTime: '3.5 Gyr' },
  { u: 0.82, tGyr: 9.2, label: 'Solar System', shortTime: '9.2 Gyr', minor: true },
  { u: 1.0, tGyr: T_UNIVERSE_GYR, label: 'Today', shortTime: '13.8 Gyr', edge: 'end' },
];

export const EPOCHS = [
  {
    id: 'big-bang',
    name: 'Big Bang & Plasma',
    maxT: 0.00034,
    cosmicCaption: 'A blistering hot quark–photon plasma expands rapidly with acoustic ripples.',
    galaxyCaption: 'Primordial density perturbations seed the future gravitational well of this halo.',
    nurseryCaption: 'Primordial quark–photon plasma predates heavy elements and molecular clouds.',
  },
  {
    id: 'recombination',
    name: 'Recombination · CMB',
    maxT: 0.0009,
    cosmicCaption: 'Atoms form and space turns transparent, releasing the cosmic microwave background.',
    galaxyCaption: 'Neutral hydrogen and helium decouple from light, ready to fall into dark matter wells.',
    nurseryCaption: 'Primordial quark–photon plasma predates heavy elements and molecular clouds.',
  },
  {
    id: 'dark-ages',
    name: 'Dark Ages',
    maxT: 0.11,
    cosmicCaption: 'Gravity silently pulls dark matter and cooling hydrogen along an emerging web.',
    galaxyCaption: 'Cold pristine gas streams inward toward a growing dark matter sub-halo.',
    nurseryCaption: 'Pristine neutral hydrogen cools in the dark before the first stars forge heavy elements.',
  },
  {
    id: 'cosmic-dawn',
    name: 'Cosmic Dawn & Reionization',
    maxT: 0.85,
    cosmicCaption: 'First massive stars ignite inside filament intersections, carving ionized bubbles.',
    galaxyCaption: 'Violent proto-galactic clumps ignite blue starbursts and begin coalescing.',
    nurseryCaption: 'First supernovae seed the young halo with carbon, oxygen, and silicate dust grains.',
  },
  {
    id: 'early-web',
    name: 'Filament Assembly',
    maxT: 2.0,
    cosmicCaption: 'Sheets and filaments sharpen as dwarf galaxies merge into growing nodes.',
    galaxyCaption: 'Major dwarf mergers churn tidal streams of stars and enriched supernova gas.',
    nurseryCaption: 'First supernovae seed the young halo with carbon, oxygen, and silicate dust grains.',
  },
  {
    id: 'cosmic-noon',
    name: 'Cosmic Noon',
    maxT: 5.5,
    cosmicCaption: 'Star formation peaks across the cosmos as supermassive black holes blaze bright.',
    galaxyCaption: 'Gas settles into a turbulent rotating disk fueled by an active central quasar.',
    nurseryCaption: 'Generations of spiral-arm stars enrich a cold giant H II molecular cloud with heavy elements.',
  },
  {
    id: 'disk-epoch',
    name: 'Galaxy Maturation',
    maxT: 10.5,
    cosmicCaption: 'Dark energy begins accelerating expansion while galaxies settle into spiral arms.',
    galaxyCaption: 'A calm stellar disk weaves logarithmic spiral arms laced with dark dust lanes.',
    nurseryCaption: 'Infalling gas flattens into a rotating protoplanetary disk as a G-type protostar ignites bipolar Herbig–Haro jets.',
  },
  {
    id: 'today',
    name: 'Present Day',
    maxT: Infinity,
    cosmicCaption: '13.8 billion years on, vast voids frame a mature web of billions of galaxies.',
    galaxyCaption: 'Mature stars orbit slowly through delicate spiral arms and active H II nurseries.',
    nurseryCaption: 'Primordial gas clears to reveal a mature G-type solar system of sunlit planets and fine orbital rings.',
  },
];

// Build 2048 log-spaced scale factor lookup table for flat ΛCDM
const TABLE_N = 2048;
const A_MIN = 1e-7;
const LOG_A_MIN = Math.log(A_MIN);
const LOG_A_MAX = 0.0; // ln(1.0)

const aTable = new Float64Array(TABLE_N);
const tTable = new Float64Array(TABLE_N);
const dTable = new Float64Array(TABLE_N);

function EofA(a) {
  const invA = 1 / a;
  const invA2 = invA * invA;
  return Math.sqrt(OMEGA_R * invA2 * invA2 + OMEGA_M * invA2 * invA + OMEGA_L);
}

(function buildTables() {
  for (let i = 0; i < TABLE_N; i++) {
    const f = i / (TABLE_N - 1);
    aTable[i] = Math.exp(LOG_A_MIN + f * (LOG_A_MAX - LOG_A_MIN));
  }

  // Integrate t(a) = H0^-1 ∫ da / (a E(a)) using trapezoidal rule in ln(a)
  // dt / d(ln a) = H0^-1 / E(a)
  const dlnA = (LOG_A_MAX - LOG_A_MIN) / (TABLE_N - 1);
  let tAcc = 0;
  let growthAcc = 0;

  // Initial analytic radiation-dominated tail for a < A_MIN
  tAcc = H0_INV_GYR * (0.5 * A_MIN * A_MIN / Math.sqrt(OMEGA_R));
  tTable[0] = tAcc;
  dTable[0] = 0;

  for (let i = 1; i < TABLE_N; i++) {
    const a0 = aTable[i - 1];
    const a1 = aTable[i];
    const E0 = EofA(a0);
    const E1 = EofA(a1);

    tAcc += 0.5 * dlnA * H0_INV_GYR * (1 / E0 + 1 / E1);
    tTable[i] = tAcc;

    // Linear growth integral: dI / d(ln a) = a / (a E(a))^3 = 1 / (a^2 E(a)^3)
    const g0 = 1 / (a0 * a0 * E0 * E0 * E0);
    const g1 = 1 / (a1 * a1 * E1 * E1 * E1);
    growthAcc += 0.5 * dlnA * (g0 + g1);
    dTable[i] = E1 * growthAcc;
  }

  // Normalize precisely to T_UNIVERSE_GYR and D(1) = 1
  const tScale = T_UNIVERSE_GYR / tTable[TABLE_N - 1];
  const dScale = 1 / dTable[TABLE_N - 1];
  for (let i = 0; i < TABLE_N; i++) {
    tTable[i] *= tScale;
    dTable[i] *= dScale;
  }
})();

// Precompute smooth monotonic cubic Hermite (Steffen) interpolation in log10(t + eps)
const EPS_T = 1e-6; // 1000 years offset keeps Big Bang finite and smooth
const logKnots = TIME_KNOTS.map((k) => Math.log10(k.tGyr + EPS_T));
const knotSlopes = new Float64Array(TIME_KNOTS.length);

(function buildSliderSlopes() {
  const n = TIME_KNOTS.length;
  const h = [];
  const d = [];
  for (let i = 0; i < n - 1; i++) {
    h[i] = TIME_KNOTS[i + 1].u - TIME_KNOTS[i].u;
    d[i] = (logKnots[i + 1] - logKnots[i]) / h[i];
  }
  knotSlopes[0] = d[0];
  knotSlopes[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) {
      knotSlopes[i] = 0;
    } else {
      const p = (d[i - 1] * h[i] + d[i] * h[i - 1]) / (h[i - 1] + h[i]);
      const lim = 2 * Math.min(Math.abs(d[i - 1]), Math.abs(d[i]));
      knotSlopes[i] = Math.sign(p) * Math.min(Math.abs(p), lim);
    }
  }
})();

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function evalLogTFromU(u) {
  const n = TIME_KNOTS.length;
  if (u <= 0) return logKnots[0];
  if (u >= 1) return logKnots[n - 1];
  let idx = 0;
  for (let i = 0; i < n - 1; i++) {
    if (u >= TIME_KNOTS[i].u && u <= TIME_KNOTS[i + 1].u) {
      idx = i;
      break;
    }
  }
  const u0 = TIME_KNOTS[idx].u;
  const h = TIME_KNOTS[idx + 1].u - u0;
  const s = (u - u0) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  return (
    h00 * logKnots[idx] +
    h10 * h * knotSlopes[idx] +
    h01 * logKnots[idx + 1] +
    h11 * h * knotSlopes[idx + 1]
  );
}

/**
 * Convert normalized timeline slider position u ∈ [0, 1] → cosmic age in Gyr.
 */
export function sliderToTimeGyr(u) {
  const uc = clamp01(u);
  if (uc === 0) return 0;
  if (uc === 1) return T_UNIVERSE_GYR;
  const logT = evalLogTFromU(uc);
  return Math.max(0, Math.min(T_UNIVERSE_GYR, Math.pow(10, logT) - EPS_T));
}

/**
 * Inverse mapping: cosmic age in Gyr → slider position u ∈ [0, 1].
 */
export function timeGyrToSlider(tGyr) {
  if (tGyr <= 0) return 0;
  if (tGyr >= T_UNIVERSE_GYR) return 1;
  const targetLog = Math.log10(tGyr + EPS_T);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 28; i++) {
    const mid = 0.5 * (lo + hi);
    if (evalLogTFromU(mid) < targetLog) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

function sampleCosmologyAtTime(tGyr) {
  if (tGyr <= tTable[0]) {
    return { a: aTable[0], growth: dTable[0] };
  }
  if (tGyr >= tTable[TABLE_N - 1]) {
    return { a: 1.0, growth: 1.0 };
  }
  let lo = 0;
  let hi = TABLE_N - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (tTable[mid] <= tGyr) lo = mid;
    else hi = mid;
  }
  const f = (tGyr - tTable[lo]) / (tTable[hi] - tTable[lo]);
  const a = aTable[lo] + f * (aTable[hi] - aTable[lo]);
  const growth = dTable[lo] + f * (dTable[hi] - dTable[lo]);
  return { a, growth };
}

/**
 * Madau & Dickinson (2014) cosmic star formation rate density, normalized ~[0, 1].
 */
export function cosmicSFR(z) {
  const zp = 1 + Math.min(z, 25);
  const raw = Math.pow(zp, 2.7) / (1 + Math.pow(zp / 2.9, 5.6));
  // Peak occurs around z ≈ 1.9 where raw ≈ 0.135
  return Math.min(1, raw / 0.135);
}

/**
 * Smoothstep helper for readable cosmological transitions.
 */
export function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Compute full physical + visual cosmological state from slider position u ∈ [0, 1].
 */
export function getCosmologyState(u) {
  const uc = clamp01(u);
  const tGyr = sliderToTimeGyr(uc);
  const { a, growth } = sampleCosmologyAtTime(tGyr);
  const z = 1 / a - 1;
  const tCmbK = T_CMB_0 / a;
  const sfr = cosmicSFR(z);

  // Balanced quasi-physical expansion factor so the universe visibly expands
  // from the Big Bang plasma while filling the frame gracefully during CMB/Dark Ages.
  const aVis = 0.22 + 0.78 * Math.pow(smoothstep(0.0, 0.98, uc), 0.76);

  // Visual growth parameter used by GPU Zel'dovich evolution:
  // Smoothly grows from gentle ripples at recombination into crisp filaments & virialized nodes.
  const webGrowth = smoothstep(0.06, 0.96, uc) * 0.42 + Math.pow(growth, 0.72) * 0.58;

  // Epoch selection
  let epoch = EPOCHS[EPOCHS.length - 1];
  for (let i = 0; i < EPOCHS.length; i++) {
    if (tGyr < EPOCHS[i].maxT) {
      epoch = EPOCHS[i];
      break;
    }
  }

  return {
    u: uc,
    tGyr,
    a,
    aVis,
    z,
    growth,
    webGrowth,
    tCmbK,
    sfr,
    epoch,
  };
}

export function formatCosmicTime(tGyr, u) {
  if (u < 0.004) return '10⁻³² sec';
  const years = tGyr * 1e9;
  if (u < 0.025 && years < 500) {
    // Smooth logarithmic flash through early plasma seconds -> years
    const sec = Math.pow(10, -2 + (u / 0.025) * 8.2);
    if (sec < 1) return '< 1 second';
    if (sec < 60) return `${Math.round(sec)} seconds`;
    if (sec < 3600) return `${Math.round(sec / 60)} minutes`;
    return `${Math.round(sec / 86400)} days`;
  }
  if (years < 1e6) {
    const k = Math.max(1, Math.round(years / 1000));
    return `${(k * 1000).toLocaleString('en-US')} Years`;
  }
  if (tGyr < 1.0) {
    const myr = tGyr * 1000;
    return myr < 10 ? `${myr.toFixed(1)} Million Years` : `${Math.round(myr)} Million Years`;
  }
  return `${tGyr.toFixed(2)} Billion Years`;
}

export function formatRedshift(z, u) {
  if (u < 0.015 || z > 1e6) return 'z > 10⁶';
  if (z >= 100) return `z ≈ ${Math.round(z).toLocaleString('en-US')}`;
  if (z >= 10) return `z = ${z.toFixed(1)}`;
  return `z = ${z.toFixed(2)}`;
}

export function formatTemperature(tempK, u) {
  if (u < 0.008) return '10²⁷ K';
  if (tempK >= 1e6) {
    const exp = Math.floor(Math.log10(tempK));
    const sup = String(exp)
      .split('')
      .map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)])
      .join('');
    return `10${sup} K`;
  }
  if (tempK >= 100) return `${Math.round(tempK).toLocaleString('en-US')} K`;
  return `${tempK.toFixed(1)} K`;
}

/**
 * Stage-aware educational caption for the Solar Nursery zoom tier.
 */
export function getNurseryCaption(tGyr, epoch) {
  if (!Number.isFinite(tGyr)) {
    return (
      epoch?.nurseryCaption ??
      'Primordial gas clears to reveal a mature G-type solar system of sunlit planets and fine orbital rings.'
    );
  }
  if (tGyr < 0.001) {
    return 'Primordial quark–photon plasma predates heavy elements and molecular clouds.';
  }
  if (tGyr < 0.15) {
    return 'Pristine neutral hydrogen cools in the dark before the first stars forge heavy elements.';
  }
  if (tGyr < 2.0) {
    return 'First supernovae seed the young halo with carbon, oxygen, and silicate dust grains.';
  }
  if (tGyr < 8.4) {
    return 'Generations of spiral-arm stars enrich a cold giant H II molecular cloud with heavy elements.';
  }
  if (tGyr < 9.02) {
    return 'A cold, turbulent dusty molecular cloud core collapses under self-gravity inside the spiral arm.';
  }
  if (tGyr < 9.36) {
    return 'Infalling gas flattens into a rotating protoplanetary disk as a G-type protostar ignites bipolar Herbig–Haro jets.';
  }
  if (tGyr < 9.95) {
    return 'Accreting protoplanets carve concentric dark orbital dust gaps across the cooling transition disk.';
  }
  return 'Primordial gas clears to reveal a mature G-type solar system of sunlit planets and fine orbital rings.';
}

/**
 * Concise stage badge label for the Solar Nursery zoom tier.
 */
export function getNurseryStageLabel(tGyr) {
  if (tGyr < 2.0) return 'Primordial Gas';
  if (tGyr < 8.4) return 'Enriched H II Cloud';
  if (tGyr < 9.02) return 'Collapsing Cloud Core';
  if (tGyr < 9.36) return 'Protoplanetary Disk & Jets';
  if (tGyr < 9.95) return 'Gap-Carved Transition Disk';
  return 'Young Planetary System';
}
