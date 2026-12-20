/**
 * 3D Spectral Cosmic Web initial-conditions generator on a 64^3 periodic grid.
 * Generates a ΛCDM-inspired matter power spectrum P(k), solves Poisson's equation
 * for Zel'dovich displacement vectors Ψ = i k / k^2 * δ_k via in-place Radix-2 3D FFT,
 * centers the hero Milky-Way-like filament halo at world (0,0,0), identifies 6 additional
 * clickable galaxies across distinct environments, and packs GPU particle buffers
 * inside a seamless spherical horizon window.
 */

export const GRID_N = 64;
export const BOX_SIZE = 160.0; // World units (~160 Mpc comoving)
export const HALF_BOX = BOX_SIZE * 0.5;
export const SPHERE_RADIUS = 74.0;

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

/**
 * Iterative in-place 1D Radix-2 FFT on Float32Array real/imag buffers of length n (power of 2).
 * inverse=true computes Σ x_k e^{+i 2π k n / N} without 1/N scaling.
 */
function fft1d(re, im, n, inverse) {
  // Bit reversal
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      let ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (sign * 2.0 * Math.PI) / len;
    const wLenR = Math.cos(ang);
    const wLenI = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wR = 1.0;
      let wI = 0.0;
      for (let k = 0; k < half; k++) {
        const idx0 = i + k;
        const idx1 = idx0 + half;
        const uR = re[idx0];
        const uI = im[idx0];
        const vR = re[idx1] * wR - im[idx1] * wI;
        const vI = re[idx1] * wI + im[idx1] * wR;
        re[idx0] = uR + vR;
        im[idx0] = uI + vI;
        re[idx1] = uR - vR;
        im[idx1] = uI - vI;
        const nextWR = wR * wLenR - wI * wLenI;
        wI = wR * wLenI + wI * wLenR;
        wR = nextWR;
      }
    }
  }
}

function ifft3d(re, im, n, scratchR, scratchI) {
  const n2 = n * n;
  // X rows
  for (let z = 0; z < n; z++) {
    const zOff = z * n2;
    for (let y = 0; y < n; y++) {
      const rowOff = zOff + y * n;
      for (let x = 0; x < n; x++) {
        scratchR[x] = re[rowOff + x];
        scratchI[x] = im[rowOff + x];
      }
      fft1d(scratchR, scratchI, n, true);
      for (let x = 0; x < n; x++) {
        re[rowOff + x] = scratchR[x];
        im[rowOff + x] = scratchI[x];
      }
    }
  }
  // Y columns
  for (let z = 0; z < n; z++) {
    const zOff = z * n2;
    for (let x = 0; x < n; x++) {
      for (let y = 0; y < n; y++) {
        const idx = zOff + y * n + x;
        scratchR[y] = re[idx];
        scratchI[y] = im[idx];
      }
      fft1d(scratchR, scratchI, n, true);
      for (let y = 0; y < n; y++) {
        const idx = zOff + y * n + x;
        re[idx] = scratchR[y];
        im[idx] = scratchI[y];
      }
    }
  }
  // Z depth
  for (let y = 0; y < n; y++) {
    const yOff = y * n;
    for (let x = 0; x < n; x++) {
      const xyOff = yOff + x;
      for (let z = 0; z < n; z++) {
        const idx = z * n2 + xyOff;
        scratchR[z] = re[idx];
        scratchI[z] = im[idx];
      }
      fft1d(scratchR, scratchI, n, true);
      for (let z = 0; z < n; z++) {
        const idx = z * n2 + xyOff;
        re[idx] = scratchR[z];
        im[idx] = scratchI[z];
      }
    }
  }
}

function wrapDelta(a, b) {
  let d = a - b;
  if (d > HALF_BOX) d -= BOX_SIZE;
  if (d < -HALF_BOX) d += BOX_SIZE;
  return d;
}

function sampleTrilinear(field, gx, gy, gz, n) {
  const x = ((gx % n) + n) % n;
  const y = ((gy % n) + n) % n;
  const z = ((gz % n) + n) % n;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const x1 = (x0 + 1) & (n - 1);
  const y1 = (y0 + 1) & (n - 1);
  const z1 = (z0 + 1) & (n - 1);
  const fx = x - x0;
  const fy = y - y0;
  const fz = z - z0;
  const n2 = n * n;

  const c000 = field[z0 * n2 + y0 * n + x0];
  const c100 = field[z0 * n2 + y0 * n + x1];
  const c010 = field[z0 * n2 + y1 * n + x0];
  const c110 = field[z0 * n2 + y1 * n + x1];
  const c001 = field[z1 * n2 + y0 * n + x0];
  const c101 = field[z1 * n2 + y0 * n + x1];
  const c011 = field[z1 * n2 + y1 * n + x0];
  const c111 = field[z1 * n2 + y1 * n + x1];

  const c00 = c000 + (c100 - c000) * fx;
  const c10 = c010 + (c110 - c010) * fx;
  const c01 = c001 + (c101 - c001) * fx;
  const c11 = c011 + (c111 - c011) * fx;
  const c0 = c00 + (c10 - c00) * fy;
  const c1 = c01 + (c11 - c01) * fy;
  return c0 + (c1 - c0) * fz;
}

function circularShift3D(src, n, sx, sy, sz) {
  const dst = new Float32Array(src.length);
  const n2 = n * n;
  for (let z = 0; z < n; z++) {
    const nz = (((z + sz) % n) + n) % n;
    const zSrcOff = z * n2;
    const zDstOff = nz * n2;
    for (let y = 0; y < n; y++) {
      const ny = (((y + sy) % n) + n) % n;
      const ySrcOff = zSrcOff + y * n;
      const yDstOff = zDstOff + ny * n;
      for (let x = 0; x < n; x++) {
        const nx = (((x + sx) % n) + n) % n;
        dst[yDstOff + nx] = src[ySrcOff + x];
      }
    }
  }
  return dst;
}

/**
 * Morphology presets assigned to featured clickable galaxy nodes in the cosmic web.
 */
const GALAXY_PRESETS = [
  {
    id: 'milky-way-analog',
    name: 'Aurelia',
    type: 'Grand-Design Spiral',
    armCount: 2,
    spiralTightness: 0.36,
    barStrength: 0.34,
    bulgeRatio: 0.2,
    ellipticity: 0.0,
    starFormation: 1.0,
    tilt: [0.68, 0.34],
    radiusScale: 1.0,
    diskTint: [0.68, 0.82, 1.0],
    bulgeTint: [1.0, 0.78, 0.48],
    agnStrength: 1.0,
  },
  {
    id: 'cluster-giant',
    name: 'Vespera Giant',
    type: 'Cluster Elliptical',
    armCount: 2,
    spiralTightness: 0.55,
    barStrength: 0.0,
    bulgeRatio: 0.82,
    ellipticity: 0.72,
    starFormation: 0.24,
    tilt: [0.42, -0.58],
    radiusScale: 1.18,
    diskTint: [1.0, 0.76, 0.48],
    bulgeTint: [1.0, 0.66, 0.38],
    agnStrength: 1.45,
  },
  {
    id: 'barred-spiral',
    name: 'Solenne',
    type: 'Barred Spiral',
    armCount: 2,
    spiralTightness: 0.42,
    barStrength: 0.72,
    bulgeRatio: 0.24,
    ellipticity: 0.0,
    starFormation: 0.92,
    tilt: [-0.52, 0.48],
    radiusScale: 0.96,
    diskTint: [0.64, 0.84, 1.0],
    bulgeTint: [1.0, 0.79, 0.46],
    agnStrength: 0.85,
  },
  {
    id: 'starburst-spiral',
    name: 'Cygnus Bloom',
    type: 'Starburst Multi-Arm',
    armCount: 4,
    spiralTightness: 0.45,
    barStrength: 0.14,
    bulgeRatio: 0.14,
    ellipticity: 0.0,
    starFormation: 1.38,
    tilt: [0.85, -0.18],
    radiusScale: 0.92,
    diskTint: [0.54, 0.78, 1.0],
    bulgeTint: [1.0, 0.86, 0.62],
    agnStrength: 1.15,
  },
  {
    id: 'crimson-lenticular',
    name: 'Kestrel Ring',
    type: 'Ringed Lenticular',
    armCount: 3,
    spiralTightness: 0.24,
    barStrength: 0.25,
    bulgeRatio: 0.48,
    ellipticity: 0.22,
    starFormation: 0.56,
    tilt: [0.28, 0.72],
    radiusScale: 0.95,
    diskTint: [0.86, 0.84, 1.0],
    bulgeTint: [1.0, 0.7, 0.42],
    agnStrength: 0.78,
  },
  {
    id: 'blue-pinwheel',
    name: 'Nereid',
    type: 'Loose Pinwheel',
    armCount: 3,
    spiralTightness: 0.5,
    barStrength: 0.1,
    bulgeRatio: 0.12,
    ellipticity: 0.0,
    starFormation: 1.28,
    tilt: [-0.74, -0.35],
    radiusScale: 0.88,
    diskTint: [0.56, 0.82, 1.0],
    bulgeTint: [1.0, 0.88, 0.68],
    agnStrength: 0.7,
  },
  {
    id: 'ember-spiral',
    name: 'Ophiuchus',
    type: 'Aged Spiral',
    armCount: 2,
    spiralTightness: 0.31,
    barStrength: 0.44,
    bulgeRatio: 0.38,
    ellipticity: 0.08,
    starFormation: 0.65,
    tilt: [0.55, -0.82],
    radiusScale: 1.02,
    diskTint: [0.78, 0.82, 0.98],
    bulgeTint: [1.0, 0.72, 0.42],
    agnStrength: 0.9,
  },
];

export function generateCosmicWeb(seed = 20261219) {
  const n = GRID_N;
  const n2 = n * n;
  const n3 = n * n * n;
  const rng = mulberry32(seed);

  // Allocate complex density modes
  const deltaR = new Float32Array(n3);
  const deltaI = new Float32Array(n3);

  const psiXR = new Float32Array(n3);
  const psiXI = new Float32Array(n3);
  const psiYR = new Float32Array(n3);
  const psiYI = new Float32Array(n3);
  const psiZR = new Float32Array(n3);
  const psiZI = new Float32Array(n3);

  // Populate Hermitian-like spectral modes (real part of IFFT gives exact real Gaussian field)
  for (let iz = 0; iz < n; iz++) {
    const kz = iz <= n / 2 ? iz : iz - n;
    for (let iy = 0; iy < n; iy++) {
      const ky = iy <= n / 2 ? iy : iy - n;
      for (let ix = 0; ix < n; ix++) {
        const kx = ix <= n / 2 ? ix : ix - n;
        const idx = iz * n2 + iy * n + ix;
        const k2 = kx * kx + ky * ky + kz * kz;
        if (k2 === 0) continue;

        const k = Math.sqrt(k2);
        // Eisenstein-Hu inspired matter power spectrum with smooth UV cutoff
        const transfer = 1.0 / Math.pow(1.0 + Math.pow(k / 3.8, 2.0), 1.95);
        const pk = Math.pow(k, 0.96) * transfer * Math.exp(-(k * k) / (19.0 * 19.0));
        const amp = Math.sqrt(pk);

        const dR = gaussianRand(rng) * amp;
        const dI = gaussianRand(rng) * amp;
        deltaR[idx] = dR;
        deltaI[idx] = dI;

        // Poisson solver for inverse FFT convention e^{+i k·q}:
        // Ψ_k = (+i k / k^2) * δ_k => (-k/k^2 * dI, +k/k^2 * dR)
        const invK2 = 1.0 / k2;
        const fx = kx * invK2;
        const fy = ky * invK2;
        const fz = kz * invK2;

        psiXR[idx] = -fx * dI;
        psiXI[idx] = fx * dR;
        psiYR[idx] = -fy * dI;
        psiYI[idx] = fy * dR;
        psiZR[idx] = -fz * dI;
        psiZI[idx] = fz * dR;
      }
    }
  }

  // Note: To ensure exact physical alignment between δ and ∇·Ψ using real part of IFFT,
  // enforce Hermitian conjugate symmetry on δ_k once? No, actually if we keep random modes
  // without conjugate symmetry, Re(IFFT(i k δ)) = -∇·Re(IFFT(δ)) STILL holds identically
  // because ∂/∂q_j Re(e^{i k·q}) = Re(i k_j e^{i k·q})! So Re(Ψ) always converges into Re(δ) > 0.
  const scratchR = new Float32Array(n);
  const scratchI = new Float32Array(n);

  ifft3d(deltaR, deltaI, n, scratchR, scratchI);
  ifft3d(psiXR, psiXI, n, scratchR, scratchI);
  ifft3d(psiYR, psiYI, n, scratchR, scratchI);
  ifft3d(psiZR, psiZI, n, scratchR, scratchI);

  // Normalize δ to zero mean and unit standard deviation
  let mean = 0;
  for (let i = 0; i < n3; i++) mean += deltaR[i];
  mean /= n3;

  let varSum = 0;
  for (let i = 0; i < n3; i++) {
    const v = deltaR[i] - mean;
    deltaR[i] = v;
    varSum += v * v;
  }
  const std = Math.sqrt(varSum / n3) || 1.0;
  const invStd = 1.0 / std;

  // Scale Ψ proportionally so Zel'dovich filament collapse peaks crisply at D(1)=1
  // The grid derivative uses k in integer cycles per BOX_SIZE => multiply by BOX_SIZE / (2π)
  const dispScale = invStd * (BOX_SIZE / (2.0 * Math.PI)) * 0.44;
  for (let i = 0; i < n3; i++) {
    deltaR[i] *= invStd;
    psiXR[i] *= dispScale;
    psiYR[i] *= dispScale;
    psiZR[i] *= dispScale;
  }

  // Locate local 26-neighbor maxima of δ to extract halo peaks
  const rawPeaks = [];
  for (let z = 0; z < n; z++) {
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const val = deltaR[z * n2 + y * n + x];
        if (val < 1.9) continue;
        let isMax = true;
        for (let dz = -1; dz <= 1 && isMax; dz++) {
          const nz = (z + dz + n) & (n - 1);
          for (let dy = -1; dy <= 1 && isMax; dy++) {
            const ny = (y + dy + n) & (n - 1);
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dy === 0 && dz === 0) continue;
              const nx = (x + dx + n) & (n - 1);
              if (deltaR[nz * n2 + ny * n + nx] > val) {
                isMax = false;
                break;
              }
            }
          }
        }
        if (isMax) {
          rawPeaks.push({ x, y, z, delta: val });
        }
      }
    }
  }
  rawPeaks.sort((a, b) => b.delta - a.delta);

  // Select Hero Galaxy peak: a rich filament-intersection halo (δ ~ 2.4–3.6)
  let heroPeak = rawPeaks[Math.min(2, rawPeaks.length - 1)] || { x: 32, y: 32, z: 32, delta: 2.5 };
  for (const p of rawPeaks) {
    if (p.delta >= 2.6 && p.delta <= 3.55) {
      heroPeak = p;
      break;
    }
  }

  // Circularly shift fields so heroPeak moves exactly to center (32, 32, 32) => world (0,0,0)
  const center = n >> 1;
  const shiftX = center - heroPeak.x;
  const shiftY = center - heroPeak.y;
  const shiftZ = center - heroPeak.z;

  const delta = circularShift3D(deltaR, n, shiftX, shiftY, shiftZ);
  const psiX = circularShift3D(psiXR, n, shiftX, shiftY, shiftZ);
  const psiY = circularShift3D(psiYR, n, shiftX, shiftY, shiftZ);
  const psiZ = circularShift3D(psiZR, n, shiftX, shiftY, shiftZ);

  // Build shifted halo list in world coordinates
  const cellToWorld = BOX_SIZE / n;
  const halos = rawPeaks.map((p) => {
    const gx = (p.x + shiftX + n * 4) % n;
    const gy = (p.y + shiftY + n * 4) % n;
    const gz = (p.z + shiftZ + n * 4) % n;
    const qx = (gx - center) * cellToWorld;
    const qy = (gy - center) * cellToWorld;
    const qz = (gz - center) * cellToWorld;
    const idx = gz * n2 + gy * n + gx;
    return {
      qx,
      qy,
      qz,
      dx: psiX[idx],
      dy: psiY[idx],
      dz: psiZ[idx],
      delta: p.delta,
      dist: Math.hypot(qx, qy, qz),
    };
  });

  // Sort halo peaks so index 0 is the Hero Galaxy at (0,0,0)
  halos.sort((a, b) => {
    if (a.dist < 1.0 && b.dist >= 1.0) return -1;
    if (b.dist < 1.0 && a.dist >= 1.0) return 1;
    return b.delta - a.delta;
  });

  // Choose 7 well-separated featured galaxies inside inner sphere for click-to-zoom
  const featuredGalaxies = [];
  const heroHalo = halos[0];
  featuredGalaxies.push({
    ...GALAXY_PRESETS[0],
    qx: 0,
    qy: 0,
    qz: 0,
    dx: 0, // Pin hero galaxy displacement to exact 0 for ultra-stable zooming
    dy: 0,
    dz: 0,
    delta: heroHalo ? heroHalo.delta : 3.0,
    index: 0,
  });

  for (let i = 1; i < halos.length && featuredGalaxies.length < GALAXY_PRESETS.length; i++) {
    const h = halos[i];
    if (h.dist < 12.0 || h.dist > 44.0) continue;
    let tooClose = false;
    for (const fg of featuredGalaxies) {
      const dd = Math.hypot(h.qx - fg.qx, h.qy - fg.qy, h.qz - fg.qz);
      if (dd < 14.5) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    const preset = GALAXY_PRESETS[featuredGalaxies.length];
    featuredGalaxies.push({
      ...preset,
      qx: h.qx,
      qy: h.qy,
      qz: h.qz,
      dx: h.dx,
      dy: h.dy,
      dz: h.dz,
      delta: h.delta,
      index: featuredGalaxies.length,
    });
  }

  // Filter halos to keep nearest-attractor search fast (top 180 overdensities)
  const attractors = halos.slice(0, 180);

  // Sample ~90,000 cosmic-web particles inside a smooth spherical horizon window
  const TARGET_PARTICLES = 90000;
  const posArr = new Float32Array(TARGET_PARTICLES * 3);
  const dispArr = new Float32Array(TARGET_PARTICLES * 3);
  const haloArr = new Float32Array(TARGET_PARTICLES * 3);
  const metaArr = new Float32Array(TARGET_PARTICLES * 3);

  const worldToCell = n / BOX_SIZE;
  let count = 0;

  // Stratify across a jittered 3D grid inside sphere first for ultra-even initial cosmos,
  // then top up slightly in filament/halo corridors for rich high-density knots.
  const sN = 52; // 52^3 * (π/6) ≈ 73,600 inside sphere
  const step = (SPHERE_RADIUS * 2.0) / sN;
  for (let iz = 0; iz < sN && count < 72000; iz++) {
    for (let iy = 0; iy < sN && count < 72000; iy++) {
      for (let ix = 0; ix < sN && count < 72000; ix++) {
        const qx = -SPHERE_RADIUS + (ix + rng()) * step;
        const qy = -SPHERE_RADIUS + (iy + rng()) * step;
        const qz = -SPHERE_RADIUS + (iz + rng()) * step;
        const r = Math.hypot(qx, qy, qz);
        if (r > SPHERE_RADIUS) continue;

        const gx = qx * worldToCell + center;
        const gy = qy * worldToCell + center;
        const gz = qz * worldToCell + center;

        const d = sampleTrilinear(delta, gx, gy, gz, n);
        let dx = sampleTrilinear(psiX, gx, gy, gz, n);
        let dy = sampleTrilinear(psiY, gx, gy, gz, n);
        let dz = sampleTrilinear(psiZ, gx, gy, gz, n);

        // Compute relative vector to nearest halo attractor within 14 units for clean virialization
        let hx = 0;
        let hy = 0;
        let hz = 0;
        if (d > 0.35) {
          let bestD2 = 14.0 * 14.0;
          let best = null;
          for (let k = 0; k < attractors.length; k++) {
            const a = attractors[k];
            const ddx = a.qx - qx;
            const ddy = a.qy - qy;
            const ddz = a.qz - qz;
            const dist2 = ddx * ddx + ddy * ddy + ddz * ddz;
            if (dist2 < bestD2) {
              bestD2 = dist2;
              best = a;
            }
          }
          if (best) {
            hx = (best.qx + best.dx) - (qx + dx);
            hy = (best.qy + best.dy) - (qy + dy);
            hz = (best.qz + best.dz) - (qz + dz);
          }
        }

        const i3 = count * 3;
        posArr[i3] = qx;
        posArr[i3 + 1] = qy;
        posArr[i3 + 2] = qz;

        dispArr[i3] = dx;
        dispArr[i3 + 1] = dy;
        dispArr[i3 + 2] = dz;

        haloArr[i3] = hx;
        haloArr[i3 + 1] = hy;
        haloArr[i3 + 2] = hz;

        const radialFade = Math.max(0, Math.min(1, 1.0 - Math.pow(r / SPHERE_RADIUS, 3.0)));
        metaArr[i3] = d;
        metaArr[i3 + 1] = rng();
        metaArr[i3 + 2] = radialFade;
        count++;
      }
    }
  }

  // Top up remaining ~18,000 particles directly biased around cosmic web nodes/filaments
  // so galaxy clusters and glowing filaments have crisp, cinematic density.
  while (count < TARGET_PARTICLES) {
    const a = attractors[Math.floor(Math.pow(rng(), 1.3) * attractors.length)];
    const spread = 1.2 + Math.pow(rng(), 1.45) * 9.5;
    const theta = Math.acos(2 * rng() - 1);
    const phi = rng() * Math.PI * 2;
    const ox = Math.sin(theta) * Math.cos(phi) * spread;
    const oy = Math.sin(theta) * Math.sin(phi) * spread;
    const oz = Math.cos(theta) * spread;

    const qx = wrapDelta(a.qx + ox, 0);
    const qy = wrapDelta(a.qy + oy, 0);
    const qz = wrapDelta(a.qz + oz, 0);
    const r = Math.hypot(qx, qy, qz);
    if (r > SPHERE_RADIUS * 0.96) continue;

    const gx = qx * worldToCell + center;
    const gy = qy * worldToCell + center;
    const gz = qz * worldToCell + center;

    const d = Math.max(0.8, sampleTrilinear(delta, gx, gy, gz, n));
    const dx = sampleTrilinear(psiX, gx, gy, gz, n);
    const dy = sampleTrilinear(psiY, gx, gy, gz, n);
    const dz = sampleTrilinear(psiZ, gx, gy, gz, n);

    const i3 = count * 3;
    posArr[i3] = qx;
    posArr[i3 + 1] = qy;
    posArr[i3 + 2] = qz;

    dispArr[i3] = dx;
    dispArr[i3 + 1] = dy;
    dispArr[i3 + 2] = dz;

    haloArr[i3] = (a.qx + a.dx) - (qx + dx);
    haloArr[i3 + 1] = (a.qy + a.dy) - (qy + dy);
    haloArr[i3 + 2] = (a.qz + a.dz) - (qz + dz);

    const radialFade = Math.max(0, Math.min(1, 1.0 - Math.pow(r / SPHERE_RADIUS, 3.0)));
    metaArr[i3] = d;
    metaArr[i3 + 1] = rng();
    metaArr[i3 + 2] = radialFade;
    count++;
  }

  // Generate 4,000 volumetric filament / dark-matter-sheet / reionization gas splats
  const GAS_COUNT = 4000;
  const gasPos = new Float32Array(GAS_COUNT * 3);
  const gasDisp = new Float32Array(GAS_COUNT * 3);
  const gasMeta = new Float32Array(GAS_COUNT * 4); // delta, seed, radialFade, sizeScale

  let gCount = 0;
  let attempts = 0;
  while (gCount < GAS_COUNT && attempts < GAS_COUNT * 14) {
    attempts++;
    const u = rng();
    let qx, qy, qz;
    if (u < 0.45) {
      // Halo-anchored reionization & cluster gas
      const a = attractors[Math.floor(rng() * attractors.length)];
      const sp = 0.8 + Math.pow(rng(), 1.3) * 8.0;
      const th = Math.acos(2 * rng() - 1);
      const ph = rng() * Math.PI * 2;
      qx = a.qx + Math.sin(th) * Math.cos(ph) * sp;
      qy = a.qy + Math.sin(th) * Math.sin(ph) * sp;
      qz = a.qz + Math.cos(th) * sp;
    } else {
      const th = Math.acos(2 * rng() - 1);
      const ph = rng() * Math.PI * 2;
      const rr = Math.pow(rng(), 0.45) * SPHERE_RADIUS * 0.94;
      qx = Math.sin(th) * Math.cos(ph) * rr;
      qy = Math.sin(th) * Math.sin(ph) * rr;
      qz = Math.cos(th) * rr;
    }
    const r = Math.hypot(qx, qy, qz);
    if (r > SPHERE_RADIUS * 0.96) continue;

    const gx = qx * worldToCell + center;
    const gy = qy * worldToCell + center;
    const gz = qz * worldToCell + center;
    const d = sampleTrilinear(delta, gx, gy, gz, n);
    if (u >= 0.45 && d < 0.05) continue;

    const i3 = gCount * 3;
    const i4 = gCount * 4;
    gasPos[i3] = qx;
    gasPos[i3 + 1] = qy;
    gasPos[i3 + 2] = qz;
    gasDisp[i3] = sampleTrilinear(psiX, gx, gy, gz, n);
    gasDisp[i3 + 1] = sampleTrilinear(psiY, gx, gy, gz, n);
    gasDisp[i3 + 2] = sampleTrilinear(psiZ, gx, gy, gz, n);

    const radialFade = Math.max(0, Math.min(1, 1.0 - Math.pow(r / SPHERE_RADIUS, 2.8)));
    gasMeta[i4] = d;
    gasMeta[i4 + 1] = rng();
    gasMeta[i4 + 2] = radialFade;
    gasMeta[i4 + 3] = 0.65 + rng() * 1.15;
    gCount++;
  }

  return {
    particleCount: count,
    posArr: posArr.subarray(0, count * 3),
    dispArr: dispArr.subarray(0, count * 3),
    haloArr: haloArr.subarray(0, count * 3),
    metaArr: metaArr.subarray(0, count * 3),

    gasCount: gCount,
    gasPos: gasPos.subarray(0, gCount * 3),
    gasDisp: gasDisp.subarray(0, gCount * 3),
    gasMeta: gasMeta.subarray(0, gCount * 4),

    featuredGalaxies,
  };
}

/**
 * Evaluate a featured galaxy's current world position at cosmic state (aVis, webGrowth).
 */
export function getGalaxyWorldPosition(galaxy, aVis, webGrowth) {
  const factor = webGrowth * 0.92;
  return [
    (galaxy.qx + galaxy.dx * factor) * aVis,
    (galaxy.qy + galaxy.dy * factor) * aVis,
    (galaxy.qz + galaxy.dz * factor) * aVis,
  ];
}
