/**
 * High-resolution single-galaxy particle & volumetric ISM/dust generator.
 * Encodes 65,000 star particles + 2,800 volumetric nebula/dust-lane splats
 * with morphological component types, birth ages, and 7 infalling proto-galactic
 * merger clumps so the entire 13.8 Gyr assembly plays smoothly on the GPU.
 *
 * Also generates compact 1,200-particle LOD disks rendered at each non-active
 * featured galaxy node so neighbors look like real tilted spirals in the cosmic web.
 */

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

function gaussianRand(rng) {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

// Component type IDs:
// 0 = Central bulge / bar (older Pop II stars)
// 1 = Exponential stellar disk (general population)
// 2 = Spiral-arm OB stars (young blue luminous knots)
// 3 = H-alpha ionized nebula / star-forming knot (emissive rose-magenta / cyan)
// 4 = Outer halo / globular clusters & tidal streams
export function generateGalaxySystem() {
  const rng = mulberry32(8842117);
  const STAR_COUNT = 65000;

  // a_disk: (radiusNorm, baseAngle, heightNorm, compType)
  const diskArr = new Float32Array(STAR_COUNT * 4);
  // a_clump: (clumpId [0..6], localOffsetX, localOffsetY, localOffsetZ)
  const clumpArr = new Float32Array(STAR_COUNT * 4);
  // a_props: (birthTimeGyr, sizeScale, brightness, randomSeed)
  const propsArr = new Float32Array(STAR_COUNT * 4);

  for (let i = 0; i < STAR_COUNT; i++) {
    const i4 = i * 4;
    const roll = rng();

    let compType = 1;
    let r = 0.2;
    let theta = rng() * Math.PI * 2;
    let z = 0;
    let birthT = 2.0;
    let size = 1.0;
    let bright = 1.0;

    if (roll < 0.23) {
      // Bulge / Bar (concentrated spheroid with warm aged stars)
      compType = 0;
      const u = Math.pow(rng(), 2.2);
      r = 0.008 + u * 0.24;
      const phi = Math.acos(2 * rng() - 1);
      theta = rng() * Math.PI * 2;
      z = Math.cos(phi) * r * (0.48 + rng() * 0.25);
      r *= Math.sin(phi) * 0.92 + 0.18;
      birthT = 0.22 + Math.pow(rng(), 1.6) * 3.4;
      size = 0.85 + rng() * 1.1;
      bright = 0.72 + Math.pow(rng(), 2.0) * 1.15;
    } else if (roll < 0.63) {
      // Exponential Stellar Disk
      compType = 1;
      r = Math.min(1.08, Math.pow(-Math.log(1.0 - rng() * 0.96), 0.92) * 0.34);
      theta = rng() * Math.PI * 2;
      const thickness = (0.042 + 0.05 * r) * Math.exp(-r * 0.65);
      z = gaussianRand(rng) * thickness;
      birthT = 0.8 + Math.pow(rng(), 0.95) * 10.5;
      size = 0.62 + rng() * 0.95;
      bright = 0.48 + rng() * 0.82;
    } else if (roll < 0.87) {
      // Spiral-Arm OB young star associations (tightly compressed in shader by density wave)
      compType = 2;
      r = 0.1 + Math.pow(rng(), 0.78) * 0.9;
      theta = rng() * Math.PI * 2;
      const thickness = 0.018 + 0.016 * r;
      z = gaussianRand(rng) * thickness;
      birthT = 1.6 + rng() * 11.9;
      size = 0.78 + Math.pow(rng(), 1.8) * 1.75;
      bright = 0.85 + Math.pow(rng(), 1.5) * 1.55;
    } else if (roll < 0.94) {
      // H II Emission knots (bright magenta/rose star-forming nebulae specks)
      compType = 3;
      r = 0.14 + Math.pow(rng(), 0.82) * 0.78;
      theta = rng() * Math.PI * 2;
      z = gaussianRand(rng) * 0.022;
      birthT = 2.0 + rng() * 11.4;
      size = 1.85 + rng() * 2.4;
      bright = 0.8 + rng() * 1.1;
    } else {
      // Outer stellar halo & globular cluster streams
      compType = 4;
      r = 0.25 + Math.pow(rng(), 0.75) * 1.18;
      const phi = Math.acos(2 * rng() - 1);
      theta = rng() * Math.PI * 2;
      z = Math.cos(phi) * r * (0.55 + rng() * 0.35);
      r *= Math.sin(phi);
      birthT = 0.18 + Math.pow(rng(), 1.9) * 2.6;
      size = 0.6 + rng() * 0.85;
      bright = 0.3 + rng() * 0.55;
    }

    diskArr[i4] = r;
    diskArr[i4 + 1] = theta;
    diskArr[i4 + 2] = z;
    diskArr[i4 + 3] = compType;

    // Assign to one of 7 proto-galactic clumps (clump 0 is primary core)
    const clumpId = rng() < 0.28 ? 0 : 1 + Math.floor(rng() * 6);
    const clumpSpread = clumpId === 0 ? 0.28 : 0.16 + rng() * 0.16;
    const cTheta = Math.acos(2 * rng() - 1);
    const cPhi = rng() * Math.PI * 2;
    const cRad = Math.pow(rng(), 0.65) * clumpSpread;

    clumpArr[i4] = clumpId;
    clumpArr[i4 + 1] = Math.sin(cTheta) * Math.cos(cPhi) * cRad;
    clumpArr[i4 + 2] = Math.cos(cTheta) * cRad * 0.72;
    clumpArr[i4 + 3] = Math.sin(cTheta) * Math.sin(cPhi) * cRad;

    propsArr[i4] = birthT;
    propsArr[i4 + 1] = size;
    propsArr[i4 + 2] = bright;
    propsArr[i4 + 3] = rng();
  }

  // Generate 2,800 volumetric ISM nebula & absorptive dust-lane splats
  // kind: 0 = dark absorptive dust lane, 1 = H-alpha rose nebula, 2 = soft blue spiral haze, 3 = warm bulge halo
  const SPLAT_COUNT = 2800;
  const sDiskArr = new Float32Array(SPLAT_COUNT * 4);
  const sClumpArr = new Float32Array(SPLAT_COUNT * 4);
  const sPropsArr = new Float32Array(SPLAT_COUNT * 4);

  for (let i = 0; i < SPLAT_COUNT; i++) {
    const i4 = i * 4;
    const roll = rng();
    let kind = 0;
    let r = 0.2;
    let theta = rng() * Math.PI * 2;
    let z = 0;
    let size = 1.0;
    let opacity = 0.5;

    if (roll < 0.42) {
      // Dark absorptive dust lanes (hugging the inner concave edge of spiral arms)
      kind = 0;
      r = 0.14 + Math.pow(rng(), 0.85) * 0.78;
      z = gaussianRand(rng) * 0.015;
      size = 0.85 + rng() * 1.15;
      opacity = 0.34 + rng() * 0.28;
    } else if (roll < 0.62) {
      // H-alpha rose/magenta ionized emission clouds
      kind = 1;
      r = 0.16 + Math.pow(rng(), 0.88) * 0.74;
      z = gaussianRand(rng) * 0.022;
      size = 0.7 + rng() * 1.1;
      opacity = 0.26 + rng() * 0.3;
    } else if (roll < 0.9) {
      // Soft sapphire spiral arm gas glow
      kind = 2;
      r = 0.12 + Math.pow(rng(), 0.8) * 0.84;
      z = gaussianRand(rng) * 0.03;
      size = 1.2 + rng() * 1.65;
      opacity = 0.14 + rng() * 0.22;
    } else {
      // Warm diffuse bulge/AGN dust halo
      kind = 3;
      r = Math.pow(rng(), 1.8) * 0.26;
      z = gaussianRand(rng) * 0.045;
      size = 1.4 + rng() * 1.8;
      opacity = 0.18 + rng() * 0.22;
    }

    sDiskArr[i4] = r;
    sDiskArr[i4 + 1] = theta;
    sDiskArr[i4 + 2] = z;
    sDiskArr[i4 + 3] = kind;

    const clumpId = rng() < 0.3 ? 0 : 1 + Math.floor(rng() * 6);
    const cSpread = 0.2 + rng() * 0.24;
    const cTh = Math.acos(2 * rng() - 1);
    const cPh = rng() * Math.PI * 2;
    const cR = Math.pow(rng(), 0.65) * cSpread;
    sClumpArr[i4] = clumpId;
    sClumpArr[i4 + 1] = Math.sin(cTh) * Math.cos(cPh) * cR;
    sClumpArr[i4 + 2] = Math.cos(cTh) * cR * 0.7;
    sClumpArr[i4 + 3] = Math.sin(cTh) * Math.sin(cPh) * cR;

    sPropsArr[i4] = 0.35 + rng() * 2.2;
    sPropsArr[i4 + 1] = size;
    sPropsArr[i4 + 2] = opacity;
    sPropsArr[i4 + 3] = rng();
  }

  // Generate 4,400 relativistic AGN jet, radio lobe & bow-shock hotspot particles
  const JET_COUNT = 4400;
  const jetPosArr = new Float32Array(JET_COUNT * 4);   // sideSign, axialDist, radialNorm, azimuth
  const jetPropsArr = new Float32Array(JET_COUNT * 4); // kind (0=spine/knots, 1=lobe, 2=hotspot), sizeScale, brightness, seed
  const knotCenters = [0.14, 0.30, 0.49, 0.68, 0.84];

  for (let i = 0; i < JET_COUNT; i++) {
    const i4 = i * 4;
    const sideSign = i % 2 === 0 ? 1.0 : -1.0;
    const roll = rng();
    let kind = 0;
    let axialDist = 0.5;
    let radialNorm = 0.2;
    let sizeScale = 1.0;
    let brightness = 1.0;

    if (roll < 0.45) {
      // Collimated X-ray/radio spine with periodic internal shock knots
      kind = 0;
      if (rng() < 0.52) {
        const kc = knotCenters[Math.floor(rng() * knotCenters.length)];
        axialDist = clamp(kc + gaussianRand(rng) * 0.032, 0.015, 0.96);
        radialNorm = Math.pow(rng(), 1.65) * 0.42;
        sizeScale = 0.95 + rng() * 1.15;
        brightness = 1.05 + rng() * 1.05;
      } else {
        axialDist = 0.015 + Math.pow(rng(), 0.92) * 0.93;
        radialNorm = Math.pow(rng(), 1.35) * 0.52;
        sizeScale = 0.68 + rng() * 0.95;
        brightness = 0.55 + rng() * 0.72;
      }
    } else if (roll < 0.87) {
      // Billowing synchrotron radio lobes flaring outward around axialDist ∈ [0.45, 0.98]
      kind = 1;
      axialDist = 0.45 + Math.pow(rng(), 0.82) * 0.53;
      radialNorm = clamp(0.08 + Math.pow(rng(), 0.55) * 0.92, 0.08, 1.0);
      sizeScale = 1.25 + rng() * 1.75;
      brightness = 0.34 + rng() * 0.52;
    } else {
      // Terminal bow-shock hotspots at lobe leading edges
      kind = 2;
      axialDist = 0.88 + Math.pow(rng(), 0.75) * 0.12;
      radialNorm = Math.pow(rng(), 0.9) * 0.82;
      sizeScale = 1.1 + rng() * 1.35;
      brightness = 0.88 + rng() * 0.95;
    }

    const azimuth = rng() * Math.PI * 2;
    jetPosArr[i4] = sideSign;
    jetPosArr[i4 + 1] = axialDist;
    jetPosArr[i4 + 2] = radialNorm;
    jetPosArr[i4 + 3] = azimuth;

    jetPropsArr[i4] = kind;
    jetPropsArr[i4 + 1] = sizeScale;
    jetPropsArr[i4 + 2] = brightness;
    jetPropsArr[i4 + 3] = rng();
  }

  // Generate 12,000 NFW triaxial dark-matter halo & orbiting sub-halo potential well particles
  const DM_COUNT = 12000;
  const dmPosArr = new Float32Array(DM_COUNT * 4);   // r, theta, phi, subhaloId (0=host, 1..16=subhalos)
  const dmPropsArr = new Float32Array(DM_COUNT * 4); // sizeScale, brightness, potentialDepth, seed

  // Precompute 16 well-distributed deterministic sub-halo centers
  const SUBHALO_COUNT = 16;
  const subhalos = [];
  const goldenAngle = Math.PI * (3.0 - Math.sqrt(5.0));
  for (let s = 0; s < SUBHALO_COUNT; s++) {
    const frac = (s + 0.5) / SUBHALO_COUNT;
    const sr = 0.48 + Math.pow(rng(), 0.85) * 1.44;
    const sph = Math.acos(clamp((1.0 - 2.0 * frac) * 0.82, -0.82, 0.82));
    const sth = (s * goldenAngle + (rng() - 0.5) * 0.25 + Math.PI * 4) % (Math.PI * 2);
    const spread = 0.075 + rng() * 0.07;
    const sinP = Math.sin(sph);
    subhalos.push({
      r: sr,
      cx: sr * sinP * Math.cos(sth),
      cy: sr * Math.cos(sph),
      cz: sr * sinP * Math.sin(sth),
      spread,
      mass: 0.65 + rng() * 0.55,
    });
  }

  const NFW_RS = 0.42;
  const nfwPeakDensity = (r) => {
    const x = r / NFW_RS;
    return (x * x) / (x * (1.0 + x) * (1.0 + x));
  };
  const nfwMaxP = nfwPeakDensity(NFW_RS) * 1.05;

  for (let i = 0; i < DM_COUNT; i++) {
    const i4 = i * 4;
    if (rng() < 0.70) {
      // Host NFW-like triaxial halo (subhaloId = 0)
      let r = 0.5;
      if (rng() < 0.14) {
        // Dense cuspy inner core sample down to 0.015
        r = 0.015 + Math.pow(rng(), 1.8) * 0.32;
      } else {
        for (let attempt = 0; attempt < 24; attempt++) {
          const cand = 0.015 + rng() * (2.3 - 0.015);
          if (rng() * nfwMaxP <= nfwPeakDensity(cand)) {
            r = cand;
            break;
          }
          r = cand;
        }
      }
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(clamp(2.0 * rng() - 1.0, -0.9998, 0.9998));
      // Smooth NFW potential proxy Φ(r) ∝ ln(1 + r/rs) / (r/rs), normalized to [0, 1]
      const x = Math.max(0.03, r / NFW_RS);
      const potentialDepth = clamp(Math.log(1.0 + x) / x, 0.0, 1.0);

      dmPosArr[i4] = r;
      dmPosArr[i4 + 1] = theta;
      dmPosArr[i4 + 2] = phi;
      dmPosArr[i4 + 3] = 0.0;

      dmPropsArr[i4] = 0.75 + (1.0 - potentialDepth * 0.3) * rng() * 1.35;
      dmPropsArr[i4 + 1] = 0.25 + potentialDepth * 0.65 + rng() * 0.2;
      dmPropsArr[i4 + 2] = potentialDepth;
      dmPropsArr[i4 + 3] = rng();
    } else {
      // Orbiting sub-halo potential well (subhaloId = 1..16)
      const sid = 1 + Math.floor(rng() * SUBHALO_COUNT);
      const sh = subhalos[sid - 1];
      const u = Math.pow(rng(), 1.45);
      const offR = u * sh.spread;
      const offTh = rng() * Math.PI * 2;
      const offPh = Math.acos(clamp(2.0 * rng() - 1.0, -1.0, 1.0));
      const sinOp = Math.sin(offPh);

      const px = sh.cx + offR * sinOp * Math.cos(offTh);
      const py = sh.cy + offR * Math.cos(offPh);
      const pz = sh.cz + offR * sinOp * Math.sin(offTh);

      const r = clamp(Math.hypot(px, py, pz), 0.015, 2.3);
      let theta = Math.atan2(pz, px);
      if (theta < 0) theta += Math.PI * 2;
      const phi = Math.acos(clamp(py / r, -0.9998, 0.9998));
      const localDepth = clamp(1.0 - u, 0.0, 1.0);
      const potentialDepth = clamp((0.35 + 0.65 * localDepth) * sh.mass * 0.9, 0.0, 1.0);

      dmPosArr[i4] = r;
      dmPosArr[i4 + 1] = theta;
      dmPosArr[i4 + 2] = phi;
      dmPosArr[i4 + 3] = sid;

      dmPropsArr[i4] = 0.65 + rng() * 1.15;
      dmPropsArr[i4 + 1] = 0.45 + localDepth * 0.65 + rng() * 0.18;
      dmPropsArr[i4 + 2] = potentialDepth;
      dmPropsArr[i4 + 3] = rng();
    }
  }

  return {
    starCount: STAR_COUNT,
    diskArr,
    clumpArr,
    propsArr,

    splatCount: SPLAT_COUNT,
    sDiskArr,
    sClumpArr,
    sPropsArr,

    jetCount: JET_COUNT,
    jetPosArr,
    jetPropsArr,

    dmCount: DM_COUNT,
    dmPosArr,
    dmPropsArr,
  };
}

/**
 * Generates compact LOD star buffer for background featured galaxies visible inside the cosmic web.
 */
export function generateGalaxyLOD() {
  const rng = mulberry32(33991);
  const count = 1100;
  const diskArr = new Float32Array(count * 4);
  const propsArr = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const i4 = i * 4;
    const roll = rng();
    let compType = 1;
    let r = 0.1;
    let theta = rng() * Math.PI * 2;
    let z = 0;

    if (roll < 0.32) {
      compType = 0;
      r = Math.pow(rng(), 2.0) * 0.26;
      z = gaussianRand(rng) * 0.08 * (1 - r);
    } else {
      compType = roll < 0.72 ? 2 : 1;
      r = 0.08 + Math.pow(rng(), 0.78) * 0.92;
      z = gaussianRand(rng) * 0.03;
    }

    diskArr[i4] = r;
    diskArr[i4 + 1] = theta;
    diskArr[i4 + 2] = z;
    diskArr[i4 + 3] = compType;

    propsArr[i4] = 0.4 + rng() * 3.0;
    propsArr[i4 + 1] = 0.8 + rng() * 1.4;
    propsArr[i4 + 2] = 0.6 + rng() * 0.9;
    propsArr[i4 + 3] = rng();
  }

  return { count, diskArr, propsArr };
}
