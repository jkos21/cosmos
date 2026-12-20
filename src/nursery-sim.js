/**
 * Procedural Solar Nursery & protoplanetary system generator (deterministic CPU side).
 * Models a giant H II molecular cloud core collapsing into a G-type protostar with
 * bipolar Herbig–Haro jets, a gap-carved transition disk, and a mature 7-planet system,
 * anchored accurately onto the parent galaxy's logarithmic spiral arms in Float64.
 */

import { getGalaxyWorldPosition } from './cosmic-web.js';
import { smoothstep } from './cosmology.js';

export const DISK_WORLD_RADIUS = 0.0024;
export const GAP_RADII = [0.235, 0.315, 0.465, 0.640, 0.835];

const PLANET_RADII = [0.105, 0.165, 0.235, 0.315, 0.465, 0.640, 0.835];
const PLANET_THETA0 = [0.65, 2.25, 4.10, 5.35, 1.48, 3.38, 5.82];
const PLANET_INCLINATIONS = [0.024, -0.018, 0.008, -0.014, 0.011, -0.021, 0.016];

export const NURSERY_ANCHORS = [
  {
    id: 'helios-nursery',
    name: 'Helios Nursery',
    armIndex: 0,
    rNorm: 0.45,
    phaseOffset: 0.025,
    localTilt: [0.22, 0.16],
    tCollapse: 8.80,
    tIgnite: 9.15,
    tGaps: 9.48,
    tMature: 9.95,
  },
  {
    id: 'orionis-cloud',
    name: 'Orionis Cloud',
    armIndex: 1,
    rNorm: 0.58,
    phaseOffset: -0.025,
    localTilt: [-0.26, 0.22],
    tCollapse: 8.82,
    tIgnite: 9.18,
    tGaps: 9.50,
    tMature: 9.98,
  },
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

function gaussianRand(rng) {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

/**
 * Exact Float64 mirror of evalClumpCenter in GALAXY_EVOLUTION_GLSL (src/shaders.js).
 */
function evalClumpCenter(cid, tGyr) {
  if (cid < 0.5) return [0.0, 0.0, 0.0];
  const angle0 = cid * 1.04719755 + Math.sin(cid * 3.1) * 0.45;
  const elev = Math.sin(cid * 2.7) * 0.48;
  const infall = 1.0 - smoothstep(0.14, 2.35 + cid * 0.14, tGyr);
  const dist = (0.14 + 0.52 * infall) * (0.78 + 0.18 * Math.sin(cid * 4.3));
  const spin = tGyr * (2.6 - 0.18 * cid) + angle0;
  return [
    Math.cos(spin) * Math.cos(elev) * dist,
    Math.sin(elev) * dist * 0.65,
    Math.sin(spin) * Math.cos(elev) * dist,
  ];
}

/**
 * Exact Float64 mirror of GALAXY_EVOLUTION_GLSL in src/shaders.js, evaluating a
 * nursery anchor's local coordinates inside its host galaxy across 13.8 Gyr.
 */
export function getNurseryGalaxyLocalPos(anchor, galaxy, tGyr, u) {
  const r = anchor.rNorm;
  const diskFactor = 1.0 - galaxy.ellipticity;
  const spiralTight = Math.max(0.18, galaxy.spiralTightness);
  const armCount = Math.max(1, galaxy.armCount);
  const patternAngle = tGyr * 0.19;
  const logR = Math.log(Math.max(0.055, r));

  const shiftedAngle =
    patternAngle -
    logR / spiralTight +
    (2.0 * Math.PI * (anchor.armIndex % armCount)) / armCount +
    anchor.phaseOffset;

  const diskX = Math.cos(shiftedAngle) * r;
  const diskZ = Math.sin(shiftedAngle) * r;

  // Exact bar stretch transform matching GALAXY_EVOLUTION_GLSL
  const barMask =
    Math.exp(-r * r * 16.0) * galaxy.barStrength * smoothstep(2.2, 6.5, tGyr) * diskFactor;
  const cb = Math.cos(patternAngle);
  const sb = Math.sin(patternAngle);
  const barX = (diskX * cb + diskZ * sb) * (1.0 + barMask * 0.85);
  const barY = (-diskX * sb + diskZ * cb) * (1.0 - barMask * 0.42);
  const sx = barX * cb - barY * sb;
  const sz = barX * sb + barY * cb;
  const sy = 0.0;

  // Early settling from a deterministic proto-clump offset
  const settleBase = smoothstep(1.15, 4.4, tGyr);
  const settle = Math.min(
    1.0,
    Math.max(0.0, settleBase + (1.0 - r) * 0.18 * smoothstep(0.5, 2.2, tGyr)),
  );

  const cid = (anchor.armIndex % 6) + 1;
  const cCenter = evalClumpCenter(cid, tGyr);
  const gasContract = 1.42 + (1.0 - 1.42) * smoothstep(0.06, 1.85, tGyr);
  const offScale = 0.88 + (0.48 - 0.88) * smoothstep(0.1, 2.2, tGyr);
  const offX = Math.cos(cid * 1.7 + anchor.phaseOffset * 20.0) * 0.06;
  const offY = Math.sin(cid * 2.3) * 0.03;
  const offZ = Math.sin(cid * 1.3 - anchor.phaseOffset * 20.0) * 0.06;
  const swirl = (1.0 - settle) * (1.2 - tGyr * 0.2);

  const clumpX = cCenter[0] * gasContract + offX * offScale + Math.sin(offZ * 8.0 + u * 22.0) * 0.028 * swirl;
  const clumpY = cCenter[1] * gasContract + offY * offScale;
  const clumpZ = cCenter[2] * gasContract + offZ * offScale + Math.cos(offY * 8.0 + u * 19.0) * 0.028 * swirl;

  const lx = clumpX + (sx - clumpX) * settle;
  const ly = clumpY + (sy - clumpY) * settle;
  const lz = clumpZ + (sz - clumpZ) * settle;

  const growScale = 0.68 + 0.32 * smoothstep(0.25, 6.0, tGyr);
  return [lx * growScale, ly * growScale, lz * growScale];
}

/**
 * Evaluate a nursery anchor's exact Float64 world position by applying its host
 * galaxy's model transform (R = Rz * Rx, scaled by 0.56 * radiusScale) + world offset.
 */
export function getNurseryWorldPosition(anchor, galaxy, state, out = [0, 0, 0]) {
  const [lx, ly, lz] = getNurseryGalaxyLocalPos(anchor, galaxy, state.tGyr, state.u);
  const gPos = getGalaxyWorldPosition(galaxy, state.aVis, state.webGrowth);

  const galScale = 0.56 * galaxy.radiusScale;
  const tiltX = galaxy.tilt[0];
  const tiltZ = galaxy.tilt[1];
  const cx = Math.cos(tiltX);
  const sx = Math.sin(tiltX);
  const cz = Math.cos(tiltZ);
  const sz = Math.sin(tiltZ);

  // Matches column-major buildModelMatrix in src/camera.js:
  // Col 0: (cz, sz, 0) * scale
  // Col 1: (-sz*cx, cz*cx, sx) * scale
  // Col 2: (sz*sx, -cz*sx, cx) * scale
  out[0] = gPos[0] + (cz * lx - sz * cx * ly + sz * sx * lz) * galScale;
  out[1] = gPos[1] + (sz * lx + cz * cx * ly - cz * sx * lz) * galScale;
  out[2] = gPos[2] + (sx * ly + cx * lz) * galScale;
  return out;
}

/**
 * Generate a 3D turbulent filamentary initial cloud coordinate in roughly [-3.8, 3.8].
 */
function sampleCloudPoint(rng, radiusMin, radiusMax) {
  const fil = Math.floor(rng() * 5);
  const filAngle = fil * ((Math.PI * 2) / 5) + Math.sin(fil * 2.1) * 0.45;
  const filElev = (rng() - 0.5) * 1.15;
  const t = rng();
  const baseR = radiusMin + (radiusMax - radiusMin) * Math.pow(t, 0.72);
  const twist = filAngle + t * 1.85 + Math.sin(t * 7.2 + fil) * 0.35;
  const jitter = 0.32 + 0.58 * t;

  const x = Math.cos(twist) * Math.cos(filElev) * baseR + gaussianRand(rng) * jitter;
  const y = Math.sin(filElev) * baseR * 0.78 + gaussianRand(rng) * jitter * 0.85;
  const z = Math.sin(twist) * Math.cos(filElev) * baseR + gaussianRand(rng) * jitter;

  return [clamp(x, -3.8, 3.8), clamp(y, -3.8, 3.8), clamp(z, -3.8, 3.8)];
}

/**
 * Generate deterministic GPU buffers for the Solar Nursery & planetary system.
 */
export function generateNurserySystem(seed = 20261220) {
  const rng = mulberry32(seed);

  // ---- Particles (42,000) ----
  const particleCount = 42000;
  const pOrbitArr = new Float32Array(particleCount * 4); // rNorm, theta0, zNorm, role
  const pCloudArr = new Float32Array(particleCount * 4); // cloudX, cloudY, cloudZ, streamPhase
  const pPropsArr = new Float32Array(particleCount * 4); // sizeScale, brightness, seed, aux

  let pIdx = 0;

  // Role 0: 24,000 protoplanetary disk particles (main disk + asteroid belt + Kuiper belt)
  const diskTotal = 24000;
  const asteroidCount = 2400;
  const kuiperCount = 3400;
  const mainDiskCount = diskTotal - asteroidCount - kuiperCount;

  for (let i = 0; i < diskTotal; i++) {
    let rNorm;
    let aux;
    let zStd = 0.35;
    let bright;
    let sizeScale;

    if (i < mainDiskCount) {
      // Smooth density profile weighted toward inner/mid disk while populating outer disk richly
      const q = rng();
      rNorm = 0.045 + Math.pow(q, 0.78) * (1.08 - 0.045);
      aux = 0.0;
      sizeScale = 0.65 + rng() * 0.95;
      bright = 0.48 + rng() * 0.72;
    } else if (i < mainDiskCount + asteroidCount) {
      // Asteroid belt band (0.355..0.395) between Mars & Jupiter analogs
      rNorm = 0.355 + rng() * 0.04;
      aux = 0.5;
      zStd = 0.22;
      sizeScale = 0.55 + rng() * 0.65;
      bright = 0.55 + rng() * 0.55;
    } else {
      // Kuiper belt band (0.88..1.08) beyond Neptune analog
      rNorm = 0.88 + rng() * 0.2;
      aux = 1.0;
      zStd = 0.38;
      sizeScale = 0.58 + rng() * 0.78;
      bright = 0.42 + rng() * 0.52;
    }

    const theta0 = rng() * Math.PI * 2;
    const zNorm = clamp(gaussianRand(rng) * zStd, -1.5, 1.5);
    const [cx, cy, cz] = sampleCloudPoint(rng, 0.45, 3.6);
    const streamPhase = rng();

    const o = pIdx * 4;
    pOrbitArr[o] = rNorm;
    pOrbitArr[o + 1] = theta0;
    pOrbitArr[o + 2] = zNorm;
    pOrbitArr[o + 3] = 0.0;

    pCloudArr[o] = cx;
    pCloudArr[o + 1] = cy;
    pCloudArr[o + 2] = cz;
    pCloudArr[o + 3] = streamPhase;

    pPropsArr[o] = sizeScale;
    pPropsArr[o + 1] = bright;
    pPropsArr[o + 2] = rng();
    pPropsArr[o + 3] = aux;
    pIdx++;
  }

  // Role 1: 7,500 ultra-fine concentric orbital trace rings on the 7 planet radii
  const ringTotal = 7500;
  const ringWeights = PLANET_RADII.map((r) => Math.pow(r, 0.48));
  const ringWeightSum = ringWeights.reduce((acc, w) => acc + w, 0);
  const ringCounts = ringWeights.map((w) => Math.floor((w / ringWeightSum) * ringTotal));
  let assignedRings = ringCounts.reduce((acc, c) => acc + c, 0);
  for (let i = 0; assignedRings < ringTotal; i = (i + 1) % PLANET_RADII.length) {
    ringCounts[i]++;
    assignedRings++;
  }

  for (let orb = 0; orb < PLANET_RADII.length; orb++) {
    const baseR = PLANET_RADII[orb];
    const cnt = ringCounts[orb];
    const orbNorm = orb / (PLANET_RADII.length - 1);
    for (let j = 0; j < cnt; j++) {
      const rNorm = baseR + gaussianRand(rng) * 0.0009;
      const clampedR = clamp(rNorm, baseR - 0.0024, baseR + 0.0024);
      const theta0 = (j / cnt) * Math.PI * 2 + (rng() - 0.5) * 0.015;
      const zNorm = clamp(gaussianRand(rng) * 0.0007, -0.0025, 0.0025);
      const [cx, cy, cz] = sampleCloudPoint(rng, 0.25, 2.2);

      const o = pIdx * 4;
      pOrbitArr[o] = clampedR;
      pOrbitArr[o + 1] = theta0;
      pOrbitArr[o + 2] = zNorm;
      pOrbitArr[o + 3] = 1.0;

      pCloudArr[o] = cx;
      pCloudArr[o + 1] = cy;
      pCloudArr[o + 2] = cz;
      pCloudArr[o + 3] = rng();

      pPropsArr[o] = 0.52 + rng() * 0.32;
      pPropsArr[o + 1] = 0.65 + rng() * 0.35;
      pPropsArr[o + 2] = rng();
      pPropsArr[o + 3] = orbNorm;
      pIdx++;
    }
  }

  // Role 2: 4,500 bipolar Herbig–Haro jets along +Y and -Y poles
  const jetTotal = 4500;
  const bowKnots = [0.28, 0.56, 0.88, 1.18];
  for (let i = 0; i < jetTotal; i++) {
    let axial;
    let aux;
    if (rng() < 0.42) {
      // Concentrate gently in bow-shock knots
      const k = bowKnots[Math.floor(rng() * bowKnots.length)];
      axial = clamp(k + gaussianRand(rng) * 0.055, 0.04, 1.35);
      aux = 1.0;
    } else {
      axial = 0.04 + Math.pow(rng(), 0.9) * (1.35 - 0.04);
      aux = 0.0;
    }
    const theta0 = rng() * Math.PI * 2;
    const poleSign = i % 2 === 0 ? 1.0 : -1.0;

    const o = pIdx * 4;
    pOrbitArr[o] = axial;
    pOrbitArr[o + 1] = theta0;
    pOrbitArr[o + 2] = poleSign;
    pOrbitArr[o + 3] = 2.0;

    pCloudArr[o] = (rng() - 0.5) * 0.45;
    pCloudArr[o + 1] = poleSign * (0.05 + rng() * 0.35);
    pCloudArr[o + 2] = (rng() - 0.5) * 0.45;
    pCloudArr[o + 3] = rng();

    pPropsArr[o] = 0.65 + rng() * 1.15;
    pPropsArr[o + 1] = 0.55 + rng() * 0.65;
    pPropsArr[o + 2] = rng();
    pPropsArr[o + 3] = aux;
    pIdx++;
  }

  // Role 3: 6,000 outer pc-scale H II nursery nebula specks & young sibling cluster stars
  const nebulaTotal = 6000;
  for (let i = 0; i < nebulaTotal; i++) {
    const isSiblingStar = rng() >= 0.72;
    const rNorm = 1.4 + Math.pow(rng(), isSiblingStar ? 0.95 : 0.72) * (13.5 - 1.4);
    const theta0 = rng() * Math.PI * 2;
    const elev = gaussianRand(rng) * (isSiblingStar ? 0.45 : 0.55);
    const zNorm = clamp(Math.sin(elev) * 1.25, -1.0, 1.0);

    // Slight filamentary clustering in outer cloud coordinates
    const arm = Math.floor(rng() * 4);
    const armAngle = theta0 + arm * 0.15;
    const cloudR = 1.6 + rng() * 4.4;
    const cx = Math.cos(armAngle) * cloudR * 0.8 + gaussianRand(rng) * 0.55;
    const cy = zNorm * 2.2 + gaussianRand(rng) * 0.45;
    const cz = Math.sin(armAngle) * cloudR * 0.8 + gaussianRand(rng) * 0.55;

    const o = pIdx * 4;
    pOrbitArr[o] = rNorm;
    pOrbitArr[o + 1] = theta0;
    pOrbitArr[o + 2] = zNorm;
    pOrbitArr[o + 3] = 3.0;

    pCloudArr[o] = cx;
    pCloudArr[o + 1] = cy;
    pCloudArr[o + 2] = cz;
    pCloudArr[o + 3] = rng();

    pPropsArr[o] = isSiblingStar ? 0.85 + rng() * 1.25 : 0.75 + rng() * 1.4;
    pPropsArr[o + 1] = isSiblingStar ? 0.75 + rng() * 0.65 : 0.32 + rng() * 0.55;
    pPropsArr[o + 2] = rng();
    pPropsArr[o + 3] = isSiblingStar ? 1.0 : rng() * 0.65;
    pIdx++;
  }

  // ---- Volumetric Splats (2,200) ----
  const splatCount = 2200;
  const sPosArr = new Float32Array(splatCount * 4);   // rNorm, theta0, zNorm, kind
  const sCloudArr = new Float32Array(splatCount * 4); // cloudX, cloudY, cloudZ, phase
  const sPropsArr = new Float32Array(splatCount * 4); // sizeScale, opacity, seed, aux

  let sIdx = 0;

  // Kind 0: 950 absorptive dark Bok-globule molecular dust pillars (aux=0) + disk lane (aux=1)
  const darkPillarCount = 620;
  const darkDiskLaneCount = 330;
  for (let i = 0; i < darkPillarCount; i++) {
    const pillar = i % 6;
    const baseAngle = pillar * ((Math.PI * 2) / 6) + Math.sin(pillar * 1.9) * 0.28;
    const rNorm = 0.35 + Math.pow(rng(), 0.76) * (8.5 - 0.35);
    const theta0 = baseAngle + gaussianRand(rng) * 0.24;
    const zNorm = clamp(gaussianRand(rng) * 0.55, -1.25, 1.25);
    const [cx, cy, cz] = sampleCloudPoint(rng, 0.4, 3.8);

    const o = sIdx * 4;
    sPosArr[o] = rNorm;
    sPosArr[o + 1] = theta0;
    sPosArr[o + 2] = zNorm;
    sPosArr[o + 3] = 0.0;

    sCloudArr[o] = cx;
    sCloudArr[o + 1] = cy;
    sCloudArr[o + 2] = cz;
    sCloudArr[o + 3] = rng();

    sPropsArr[o] = 0.9 + rng() * 1.65;
    sPropsArr[o + 1] = 0.42 + rng() * 0.48;
    sPropsArr[o + 2] = rng();
    sPropsArr[o + 3] = 0.0; // Pillar
    sIdx++;
  }

  for (let i = 0; i < darkDiskLaneCount; i++) {
    const rNorm = 0.25 + Math.pow(rng(), 0.82) * (1.05 - 0.25);
    const theta0 = rng() * Math.PI * 2;
    const zNorm = clamp(gaussianRand(rng) * 0.18, -0.5, 0.5);
    const [cx, cy, cz] = sampleCloudPoint(rng, 0.35, 3.2);

    const o = sIdx * 4;
    sPosArr[o] = rNorm;
    sPosArr[o + 1] = theta0;
    sPosArr[o + 2] = zNorm;
    sPosArr[o + 3] = 0.0;

    sCloudArr[o] = cx;
    sCloudArr[o + 1] = cy;
    sCloudArr[o + 2] = cz;
    sCloudArr[o + 3] = rng();

    sPropsArr[o] = 0.65 + rng() * 0.95;
    sPropsArr[o + 1] = 0.35 + rng() * 0.45;
    sPropsArr[o + 2] = rng();
    sPropsArr[o + 3] = 1.0; // Disk lane
    sIdx++;
  }

  // Kind 1: 820 emissive outer pc-scale H II rose-magenta Hα & cyan-teal [O III] clouds
  const h2Count = 820;
  for (let i = 0; i < h2Count; i++) {
    const isOIII = rng() >= 0.58;
    const rNorm = 1.2 + Math.pow(rng(), isOIII ? 0.85 : 0.72) * (12.5 - 1.2);
    const theta0 = rng() * Math.PI * 2;
    const zNorm = clamp(gaussianRand(rng) * 0.58, -1.2, 1.2);
    const [cx, cy, cz] = sampleCloudPoint(rng, 1.1, 3.8);

    const o = sIdx * 4;
    sPosArr[o] = rNorm;
    sPosArr[o + 1] = theta0;
    sPosArr[o + 2] = zNorm;
    sPosArr[o + 3] = 1.0;

    sCloudArr[o] = cx;
    sCloudArr[o + 1] = cy;
    sCloudArr[o + 2] = cz;
    sCloudArr[o + 3] = rng();

    sPropsArr[o] = 1.1 + rng() * 1.9;
    sPropsArr[o + 1] = 0.25 + rng() * 0.5;
    sPropsArr[o + 2] = rng();
    sPropsArr[o + 3] = isOIII ? 0.5 + rng() * 0.5 : rng() * 0.5;
    sIdx++;
  }

  // Kind 2: 406 warm infrared/amber pre-stellar core glow & protoplanetary disk thermal haze
  const coreHazeCount = 406;
  for (let i = 0; i < coreHazeCount; i++) {
    const rNorm = 0.04 + Math.pow(rng(), 1.35) * (0.95 - 0.04);
    const theta0 = rng() * Math.PI * 2;
    const zNorm = clamp(gaussianRand(rng) * 0.28, -0.9, 0.9);
    const [cx, cy, cz] = sampleCloudPoint(rng, 0.1, 2.2);

    const o = sIdx * 4;
    sPosArr[o] = rNorm;
    sPosArr[o + 1] = theta0;
    sPosArr[o + 2] = zNorm;
    sPosArr[o + 3] = 2.0;

    sCloudArr[o] = cx;
    sCloudArr[o + 1] = cy;
    sCloudArr[o + 2] = cz;
    sCloudArr[o + 3] = rng();

    sPropsArr[o] = 0.65 + rng() * 1.35;
    sPropsArr[o + 1] = 0.35 + rng() * 0.5;
    sPropsArr[o + 2] = rng();
    sPropsArr[o + 3] = rng();
    sIdx++;
  }

  // Kind 3: 24 central G-type protostar / main-sequence sun soft corona layers
  const coronaCount = 24;
  for (let i = 0; i < coronaCount; i++) {
    const t = i / (coronaCount - 1);
    const rNorm = t * 0.03;
    const theta0 = rng() * Math.PI * 2;
    const zNorm = (rng() - 0.5) * 0.04;

    const o = sIdx * 4;
    sPosArr[o] = rNorm;
    sPosArr[o + 1] = theta0;
    sPosArr[o + 2] = zNorm;
    sPosArr[o + 3] = 3.0;

    sCloudArr[o] = (rng() - 0.5) * 0.15;
    sCloudArr[o + 1] = (rng() - 0.5) * 0.15;
    sCloudArr[o + 2] = (rng() - 0.5) * 0.15;
    sCloudArr[o + 3] = t;

    sPropsArr[o] = 0.55 + t * 2.2;
    sPropsArr[o + 1] = 0.85 - t * 0.55;
    sPropsArr[o + 2] = rng();
    sPropsArr[o + 3] = t;
    sIdx++;
  }

  // ---- Celestial Bodies (8: Sun + 7 planets) ----
  const bodyCount = 8;
  const bOrbitArr = new Float32Array(bodyCount * 4); // rNorm, theta0, orbitSpeed, inclination
  const bStyleArr = new Float32Array(bodyCount * 4); // radiusScale, hasRing, atmoStrength, bodyType
  const bColorArr = new Float32Array(bodyCount * 4); // colR, colG, colB, bandContrast

  const bodies = [
    // Sun (index 0)
    { orbit: [0.0, 0.0, 0.0, 0.0], style: [2.2, 0.0, 1.0, 0.0], color: [1.0, 0.90, 0.72, 0.0] },
    // Mercury
    {
      orbit: [PLANET_RADII[0], PLANET_THETA0[0], 0.018 * Math.pow(PLANET_RADII[0], -1.5), PLANET_INCLINATIONS[0]],
      style: [0.42, 0.0, 0.0, 1.0],
      color: [0.66, 0.62, 0.58, 0.12],
    },
    // Venus
    {
      orbit: [PLANET_RADII[1], PLANET_THETA0[1], 0.018 * Math.pow(PLANET_RADII[1], -1.5), PLANET_INCLINATIONS[1]],
      style: [0.56, 0.0, 0.65, 1.0],
      color: [0.92, 0.82, 0.58, 0.35],
    },
    // Earth
    {
      orbit: [PLANET_RADII[2], PLANET_THETA0[2], 0.018 * Math.pow(PLANET_RADII[2], -1.5), PLANET_INCLINATIONS[2]],
      style: [0.62, 0.0, 0.85, 1.0],
      color: [0.24, 0.52, 0.88, 0.48],
    },
    // Mars
    {
      orbit: [PLANET_RADII[3], PLANET_THETA0[3], 0.018 * Math.pow(PLANET_RADII[3], -1.5), PLANET_INCLINATIONS[3]],
      style: [0.48, 0.0, 0.25, 1.0],
      color: [0.82, 0.42, 0.26, 0.22],
    },
    // Jupiter
    {
      orbit: [PLANET_RADII[4], PLANET_THETA0[4], 0.018 * Math.pow(PLANET_RADII[4], -1.5), PLANET_INCLINATIONS[4]],
      style: [1.18, 0.0, 0.55, 2.0],
      color: [0.84, 0.68, 0.48, 0.88],
    },
    // Saturn (with ring)
    {
      orbit: [PLANET_RADII[5], PLANET_THETA0[5], 0.018 * Math.pow(PLANET_RADII[5], -1.5), PLANET_INCLINATIONS[5]],
      style: [1.02, 1.0, 0.45, 2.0],
      color: [0.88, 0.76, 0.52, 0.65],
    },
    // Neptune
    {
      orbit: [PLANET_RADII[6], PLANET_THETA0[6], 0.018 * Math.pow(PLANET_RADII[6], -1.5), PLANET_INCLINATIONS[6]],
      style: [0.78, 0.0, 0.68, 2.0],
      color: [0.26, 0.48, 0.92, 0.42],
    },
  ];

  for (let i = 0; i < bodyCount; i++) {
    const o = i * 4;
    bOrbitArr.set(bodies[i].orbit, o);
    bStyleArr.set(bodies[i].style, o);
    bColorArr.set(bodies[i].color, o);
  }

  return {
    anchors: NURSERY_ANCHORS,
    diskWorldRadius: DISK_WORLD_RADIUS,
    gapRadii: new Float32Array(GAP_RADII),

    particleCount,
    pOrbitArr,
    pCloudArr,
    pPropsArr,

    splatCount,
    sPosArr,
    sCloudArr,
    sPropsArr,

    bodyCount,
    bOrbitArr,
    bStyleArr,
    bColorArr,
  };
}
