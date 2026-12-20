/**
 * GLSL ES 3.00 shaders for the multi-scale universe evolution simulator.
 */

export const QUAD_VS = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2(3.0, -1.0),
  vec2(-1.0, 3.0)
);
out vec2 v_uv;
void main() {
  vec2 p = POS[gl_VertexID];
  v_uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

/**
 * Ray-directed primordial Big Bang plasma, BAO acoustic fluctuations,
 * Recombination CMB decoupling surface, and deep-space backdrop.
 */
export const BACKGROUND_FS = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform mat4 u_invViewProj;
uniform vec2 u_resolution;
uniform float u_u;         // timeline [0..1]
uniform float u_timeSec;   // real elapsed time for gentle shimmer
uniform float u_zoom;      // 0 = cosmic web, 1 = single galaxy

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x),
        mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
        mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}

float fbm(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise3(p);
    p = p * 2.08 + vec3(13.1, 7.7, 3.3);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 ndc = v_uv * 2.0 - 1.0;
  vec4 pFar = u_invViewProj * vec4(ndc, 1.0, 1.0);
  vec3 dir = normalize(pFar.xyz / pFar.w);

  // Deep cosmic void backdrop
  vec3 col = vec3(0.0025, 0.0038, 0.0095);

  // Crisp circular pinpoint background stars (zero blocky voxel artifacts)
  {
    vec3 p1 = dir * 165.0;
    vec3 cell1 = floor(p1);
    vec3 f1 = fract(p1) - 0.5;
    float r1 = hash31(cell1);
    if (r1 > 0.992) {
      vec3 j1 = vec3(hash31(cell1 + 11.3), hash31(cell1 + 27.1), hash31(cell1 + 41.7)) - 0.5;
      float d = length(f1 - j1 * 0.45);
      float sB = smoothstep(0.14, 0.015, d) * smoothstep(0.992, 1.0, r1);
      vec3 sCol = mix(vec3(0.66, 0.80, 1.0), vec3(1.0, 0.86, 0.68), hash31(cell1 + 19.7));
      col += sCol * sB * 0.62 * smoothstep(0.12, 0.28, u_u);
    }

    vec3 p2 = dir * 320.0;
    vec3 cell2 = floor(p2);
    vec3 f2 = fract(p2) - 0.5;
    float r2 = hash31(cell2 + 73.1);
    if (r2 > 0.988) {
      float d = length(f2);
      float sB = smoothstep(0.12, 0.012, d) * smoothstep(0.988, 1.0, r2);
      vec3 sCol = mix(vec3(0.75, 0.84, 1.0), vec3(1.0, 0.92, 0.82), hash31(cell2 + 5.9));
      col += sCol * sB * 0.34 * smoothstep(0.14, 0.32, u_u);
    }
  }

  // Primordial Big Bang plasma flash (u < 0.09)
  float plasmaEnv = 1.0 - smoothstep(0.015, 0.11, u_u);
  if (plasmaEnv > 0.001) {
    float rScreen = length(ndc * vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0));
    float bangFlash = exp(-u_u * 40.0);
    float core = exp(-rScreen * rScreen * mix(1.35, 0.42, clamp(u_u * 8.0, 0.0, 1.0)));
    float n1 = fbm(dir * 3.8 + vec3(0.0, 0.0, u_timeSec * 0.06));
    float n2 = fbm(dir * 8.6 - vec3(u_timeSec * 0.04, 0.0, 0.0));
    float ripples = 0.5 + 0.5 * sin(rScreen * 11.0 - u_u * 85.0 + n1 * 3.0);

    vec3 hotCore = vec3(1.65, 1.32, 0.92);
    vec3 plasmaWarm = vec3(1.05, 0.38, 0.10);
    vec3 plasmaBlue = vec3(0.16, 0.34, 0.82);
    vec3 pCol = mix(plasmaBlue, plasmaWarm, smoothstep(0.28, 0.72, n1 + n2 * 0.32));
    pCol = mix(pCol, hotCore, core * (0.42 + 0.58 * bangFlash));
    pCol *= (0.45 + 0.55 * ripples * 0.42 + 0.58 * core);

    col += pCol * plasmaEnv * (0.48 + 0.95 * bangFlash) * (1.0 - 0.55 * u_zoom);
  }

  // Recombination / CMB acoustic decoupling sphere (u in [0.05, 0.22])
  float cmbEnv = smoothstep(0.045, 0.095, u_u) * (1.0 - smoothstep(0.115, 0.24, u_u));
  if (cmbEnv > 0.001) {
    float aniso = fbm(dir * 5.8 + vec3(1.7, 2.3, 4.1));
    float fine = fbm(dir * 15.0 + vec3(4.2, 1.1, 8.7));
    float micro = noise3(dir * 30.0 + vec3(2.1, 5.4, 1.3));
    float dT = (aniso * 0.62 + fine * 0.28 + micro * 0.10) - 0.49;

    // Rich high-contrast Planck-inspired sapphire / cyan / amber-gold temperature map
    vec3 cmbDeep = vec3(0.02, 0.08, 0.32);
    vec3 cmbCool = vec3(0.07, 0.34, 0.68);
    vec3 cmbMid  = vec3(0.46, 0.22, 0.07);
    vec3 cmbHot  = vec3(1.08, 0.56, 0.12);
    vec3 cmbPeak = vec3(1.32, 0.88, 0.34);

    vec3 cmbCol = mix(cmbDeep, cmbCool, smoothstep(-0.22, -0.04, dT));
    cmbCol = mix(cmbCol, cmbMid, smoothstep(-0.07, 0.05, dT));
    cmbCol = mix(cmbCol, cmbHot, smoothstep(0.02, 0.14, dT));
    cmbCol = mix(cmbCol, cmbPeak, smoothstep(0.11, 0.24, dT));

    // Redshift cooling tint as recombination fades into Dark Ages
    float cool = smoothstep(0.108, 0.225, u_u);
    cmbCol = mix(cmbCol, vec3(0.16, 0.035, 0.025), cool * 0.78);
    col += cmbCol * cmbEnv * 0.62 * (1.0 - 0.45 * u_zoom);
  }

  // Subtle ambient deep-space nebula gradient during mature cosmic web
  float lateEnv = smoothstep(0.24, 0.55, u_u);
  float amb = fbm(dir * 2.4 + vec3(3.1, 0.4, 2.7));
  col += vec3(0.008, 0.014, 0.034) * amb * lateEnv * (1.0 - 0.35 * u_zoom);

  fragColor = vec4(col, 1.0);
}
`;

/**
 * Cosmic Web 90,000-particle Zel'dovich + halo virialization shader.
 */
export const COSMIC_WEB_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_disp;
layout(location = 2) in vec3 a_halo;
layout(location = 3) in vec3 a_meta; // x=delta, y=seed, z=radialFade

uniform mat4 u_viewProj;
uniform vec3 u_camPos;
uniform float u_dpr;
uniform float u_u;
uniform float u_tGyr;
uniform float u_aVis;
uniform float u_webGrowth;
uniform float u_zoom;
uniform float u_aspectHeight;

out vec3 v_color;
out float v_alpha;

void main() {
  float delta = a_meta.x;
  float seed = a_meta.y;
  float radFade = a_meta.z;

  // Zel'dovich displacement grows linearly early, then blends smoothly into
  // halo virialization so dense nodes tighten instead of overshooting via shell-crossing.
  float zFactor = u_webGrowth * 0.92;
  vec3 pos = a_pos + a_disp * zFactor;

  float virMask = smoothstep(0.55, 2.6, delta) * smoothstep(0.32, 0.92, u_u);
  // Subtle randomized virial puff so cluster cores look volumetric rather than single pixels
  vec3 jitter = vec3(
    sin(seed * 91.7),
    cos(seed * 57.3),
    sin(seed * 133.1)
  ) * (0.28 + 0.35 * seed);
  pos += (a_halo * 0.62 + jitter) * virMask * 0.45;

  // Apply balanced cosmic expansion
  pos *= u_aVis;

  vec4 clip = u_viewProj * vec4(pos, 1.0);
  gl_Position = clip;

  float dist = max(0.01, length(pos - u_camPos));

  // Suppress particles right around the active galaxy lens when zoomed in
  // so foreground cosmic-web specks never obscure the detailed single galaxy.
  float camHole = smoothstep(0.55, 4.2, dist);
  float zoomDim = mix(1.0, 0.22 + 0.55 * camHole, smoothstep(0.32, 0.85, u_zoom));
  float centerClear = mix(1.0, smoothstep(0.28, 1.65, length(pos)), smoothstep(0.38, 0.88, u_zoom));

  // Density tiering: voids dim cleanly while filaments & clusters glow crisply
  float isVoid = 1.0 - smoothstep(-0.35, 0.65, delta);
  float isFilament = smoothstep(0.15, 1.35, delta);
  float isNode = smoothstep(1.35, 3.1, delta);

  // Epoch-driven luminosity & color physics
  float earlyPlasma = 1.0 - smoothstep(0.04, 0.14, u_u);
  float darkAges = smoothstep(0.11, 0.18, u_u) * (1.0 - smoothstep(0.20, 0.34, u_u));
  float dawnIgnite = smoothstep(0.18, 0.34, u_u);
  float noonPeak = exp(-pow((u_u - 0.56) / 0.22, 2.0));
  float lateAge = smoothstep(0.58, 1.0, u_u);

  // Hot plasma -> faint indigo dark-matter filaments -> sapphire Pop III / star-forming -> warm amber clusters
  vec3 plasmaCol = mix(vec3(0.95, 0.45, 0.16), vec3(1.35, 1.05, 0.68), clamp(0.5 + delta * 0.22, 0.0, 1.0));
  vec3 dmCol = mix(vec3(0.08, 0.16, 0.46), vec3(0.24, 0.44, 0.92), isFilament);
  vec3 dawnCol = mix(vec3(0.22, 0.56, 1.05), vec3(0.68, 0.92, 1.38), isNode);
  vec3 webCol = mix(vec3(0.18, 0.36, 0.88), vec3(0.42, 0.68, 1.18), isFilament);
  vec3 clusterCol = mix(vec3(0.92, 0.86, 1.12), vec3(1.28, 0.86, 0.48), lateAge * 0.78 + seed * 0.16);

  vec3 col = mix(dmCol, webCol, dawnIgnite);
  col = mix(col, dawnCol, exp(-pow((u_u - 0.26) / 0.11, 2.0)) * (0.45 + 0.55 * isNode));
  col = mix(col, clusterCol, isNode * (0.52 + 0.48 * dawnIgnite));
  col = mix(col, plasmaCol, earlyPlasma * 0.75);

  // Subtle boost at Cosmic Noon when star formation peaks across the cosmos
  col *= (1.0 + 0.28 * noonPeak * (isFilament + isNode));

  // Keep discrete particles very subtle during CMB so the acoustic map shines cleanly
  float cmbVeil = smoothstep(0.08, 0.19, u_u);
  // Alpha budget tuned to highlight sweeping filaments and crisp amber nodes
  float baseAlpha = 0.055 + 0.16 * isFilament + 0.22 * isNode;
  baseAlpha *= mix(1.0, 0.22, isVoid * dawnIgnite);
  baseAlpha *= mix(1.0, 0.42, darkAges * (1.0 - isNode * 0.5));
  baseAlpha *= (0.14 + 0.86 * cmbVeil);
  baseAlpha *= (0.72 + 0.28 * seed) * radFade * zoomDim * centerClear;

  // Hide very faint particles for performance & cleanliness
  if (baseAlpha < 0.004 || clip.w <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  float pSize = (1.05 + isFilament * 0.95 + isNode * 1.45 + seed * 0.55);
  float persp = (u_aspectHeight * 0.052) / max(1.8, dist);
  gl_PointSize = clamp(pSize * persp * u_dpr, 1.05 * u_dpr, 7.2 * u_dpr);

  v_color = col;
  v_alpha = baseAlpha * clamp(1.1 / max(1.0, gl_PointSize * 0.36), 0.16, 1.0);
}
`;

export const PARTICLE_FS = `#version 300 es
precision highp float;
in vec3 v_color;
in float v_alpha;
out vec4 fragColor;

void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 >= 1.0) discard;
  float core = exp(-r2 * 4.2);
  float halo = (1.0 - r2) * (1.0 - r2);
  // Guard against degenerate floating-point NaN/Inf in HDR additive blending
  vec3 safeCol = vec3(
    !(v_color.r >= 0.0) ? 0.0 : min(v_color.r, 4.0),
    !(v_color.g >= 0.0) ? 0.0 : min(v_color.g, 4.0),
    !(v_color.b >= 0.0) ? 0.0 : min(v_color.b, 4.0)
  );
  float a = (core * 0.68 + halo * 0.32) * clamp(v_alpha, 0.0, 1.0);
  fragColor = vec4(safeCol * a, a);
}
`;

/**
 * Volumetric cosmic filament haze, dark matter glow, and UV reionization bubbles.
 */
export const COSMIC_GAS_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_disp;
layout(location = 2) in vec4 a_meta; // delta, seed, radialFade, sizeScale

uniform mat4 u_viewProj;
uniform vec3 u_camPos;
uniform float u_dpr;
uniform float u_u;
uniform float u_aVis;
uniform float u_webGrowth;
uniform float u_zoom;
uniform float u_aspectHeight;

out vec3 v_color;
out float v_alpha;

void main() {
  float delta = a_meta.x;
  float seed = a_meta.y;
  float radFade = a_meta.z;
  float sizeScale = a_meta.w;

  vec3 pos = (a_pos + a_disp * (u_webGrowth * 0.90)) * u_aVis;
  vec4 clip = u_viewProj * vec4(pos, 1.0);
  gl_Position = clip;

  float dist = max(0.2, length(pos - u_camPos));
  float centerClear = mix(1.0, smoothstep(1.2, 5.5, length(pos)), smoothstep(0.35, 0.85, u_zoom));
  float zoomFade = mix(1.0, 0.16, smoothstep(0.35, 0.9, u_zoom));

  float isHalo = smoothstep(0.9, 2.3, delta);
  float isFil = smoothstep(0.0, 1.1, delta);

  // Reionization cyan UV spheres peak around u ≈ 0.22 - 0.42
  float reion = exp(-pow((u_u - 0.30) / 0.11, 2.0)) * isHalo;
  float webGlow = smoothstep(0.16, 0.48, u_u);
  float noonWarm = exp(-pow((u_u - 0.58) / 0.24, 2.0)) * isHalo;

  vec3 indigoFil = vec3(0.11, 0.20, 0.58);
  vec3 cyanBubble = vec3(0.16, 0.64, 0.96);
  vec3 whimAmber = vec3(0.68, 0.38, 0.16);

  vec3 col = indigoFil * (0.62 + 0.55 * isFil) * webGlow;
  col = mix(col, cyanBubble, reion * 0.85);
  col += whimAmber * noonWarm * 0.42;

  float alpha = (0.026 * isFil * webGlow + 0.048 * reion + 0.028 * isHalo * webGlow);
  alpha *= radFade * zoomFade * centerClear * (0.65 + 0.35 * seed);

  if (alpha < 0.002 || clip.w <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  float worldRadius = (4.8 + 4.2 * reion) * sizeScale * u_aVis;
  float px = (worldRadius * u_aspectHeight * 0.72) / max(3.0, dist);
  gl_PointSize = clamp(px * u_dpr, 6.0 * u_dpr, 130.0 * u_dpr);

  v_color = col;
  v_alpha = alpha;
}
`;

export const SOFT_SPLAT_FS = `#version 300 es
precision highp float;
in vec3 v_color;
in float v_alpha;
out vec4 fragColor;

void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float fall = exp(-r2 * 3.1) * (1.0 - r2);
  float a = fall * v_alpha;
  fragColor = vec4(v_color * a, a);
}
`;

/**
 * Shared GLSL snippet computing a galaxy particle's 3D position across 13.8 Gyr:
 * early gas infall -> 7 proto-galactic clump mergers -> settled disk/bar/spiral waves.
 */
const GALAXY_EVOLUTION_GLSL = `
vec3 evalClumpCenter(float cid, float tGyr) {
  if (cid < 0.5) {
    return vec3(0.0, 0.0, 0.0);
  }
  float angle0 = cid * 1.04719755 + sin(cid * 3.1) * 0.45;
  float elev = sin(cid * 2.7) * 0.48;
  // Tight damped orbital infall so ALL 7 proto-galactic clumps remain visible inside frame!
  float infall = 1.0 - smoothstep(0.14, 2.35 + cid * 0.14, tGyr);
  float dist = (0.14 + 0.52 * infall) * (0.78 + 0.18 * sin(cid * 4.3));
  float spin = tGyr * (2.6 - 0.18 * cid) + angle0;
  return vec3(
    cos(spin) * cos(elev) * dist,
    sin(elev) * dist * 0.65,
    sin(spin) * cos(elev) * dist
  );
}

// Compute rotated 3D galaxy local position + spiral compression metric
vec4 evalGalaxyPosition(
  vec4 aDisk,
  vec4 aClump,
  float tGyr,
  float uTime,
  float armCount,
  float spiralTight,
  float barStrength,
  float ellipticity,
  float dustPhaseOffset
) {
  float r = aDisk.x;
  float theta = aDisk.y;
  float z = aDisk.z;
  float comp = aDisk.w;

  // Settling timeline: 0 = proto-galactic clumps, 1 = settled galaxy
  float settleBase = smoothstep(1.15, 4.4, tGyr);
  // Bulge & inner core settle slightly faster than outer disk
  float settle = clamp(settleBase + (1.0 - r) * 0.18 * smoothstep(0.5, 2.2, tGyr), 0.0, 1.0);
  // Elliptical galaxies stay spheroidal and virialize faster after mergers
  float diskFactor = 1.0 - ellipticity;

  // Differential galactic rotation (pattern speed advances smoothly with cosmic age)
  float omega = 1.35 / (0.24 + r * 0.85);
  float rotAngle = theta + omega * (tGyr * 0.28 + 0.55) * mix(0.25, 1.0, diskFactor);
  // Slow rigid spiral pattern rotation
  float patternAngle = tGyr * 0.19;

  // Logarithmic spiral density wave compression
  float armWaveStrength = smoothstep(2.0, 6.2, tGyr) * diskFactor;
  float logR = log(max(0.055, r));
  float spiralPhase = armCount * (rotAngle + logR / max(0.18, spiralTight) - patternAngle) + dustPhaseOffset;

  // Compress stars naturally into organic flocculent spiral arms rather than rigid ribbons
  float compressAmt = 0.0;
  if (comp > 1.5 && comp < 3.5) {
    // OB stars and H II regions trace spiral arms with soft dispersion
    compressAmt = 0.36 * armWaveStrength;
  } else if (comp > 0.5 && comp < 1.5) {
    compressAmt = 0.18 * armWaveStrength;
  }
  float shiftedAngle = rotAngle - (sin(spiralPhase) * compressAmt) / max(1.0, armCount * 0.62);
  // Subtle organic flocculent spur break-up along arms
  shiftedAngle += sin(r * 13.5 + theta * 3.0) * 0.08 * armWaveStrength;
  // Re-evaluate phase at shifted angle for accurate arm-peak brightness (guard pow base >= 0)
  float postPhase = armCount * (shiftedAngle + logR / max(0.18, spiralTight) - patternAngle) + dustPhaseOffset;
  float wave = max(1e-4, 0.5 + 0.5 * cos(postPhase));
  float armPeak = pow(wave, 2.3) * armWaveStrength;

  // Add slight radius pinching & bar elongation
  float barMask = exp(-r * r * 16.0) * barStrength * smoothstep(2.2, 6.5, tGyr) * diskFactor;
  float rx = r;
  float rz = r;
  vec2 diskXZ = vec2(cos(shiftedAngle) * rx, sin(shiftedAngle) * rz);

  // Rotate into bar frame and stretch along X axis
  float cb = cos(patternAngle);
  float sb = sin(patternAngle);
  vec2 barLocal = vec2(diskXZ.x * cb + diskXZ.y * sb, -diskXZ.x * sb + diskXZ.y * cb);
  barLocal.x *= (1.0 + barMask * 0.85);
  barLocal.y *= (1.0 - barMask * 0.42);
  diskXZ = vec2(barLocal.x * cb - barLocal.y * sb, barLocal.x * sb + barLocal.y * cb);

  // Vertical puffing: thicker turbulent disk at Cosmic Noon, thin elegant disk today
  float zPuff = mix(2.4, 1.0, smoothstep(2.2, 8.8, tGyr));
  // Elliptical galaxies puff vertically into a majestic triaxial spheroid
  float ellPuff = mix(1.0, 2.8 + 4.2 * (1.0 - r * 0.5), ellipticity);
  float yLocal = z * zPuff * ellPuff;

  vec3 settledPos = vec3(diskXZ.x, yLocal, diskXZ.y);

  // Early proto-galactic clump / filamentary infall position
  float cid = aClump.x;
  vec3 cCenter = evalClumpCenter(cid, tGyr);
  float gasContract = mix(1.42, 1.0, smoothstep(0.06, 1.85, tGyr));
  // Subtle turbulent scatter during violent mergers
  float swirl = (1.0 - settle) * (1.2 - tGyr * 0.2);
  vec3 clumpPos = cCenter * gasContract + aClump.yzw * mix(0.88, 0.48, smoothstep(0.1, 2.2, tGyr));
  clumpPos.x += sin(aClump.z * 8.0 + uTime * 22.0) * 0.028 * swirl;
  clumpPos.z += cos(aClump.y * 8.0 + uTime * 19.0) * 0.028 * swirl;

  vec3 localPos = mix(clumpPos, settledPos, settle);
  // Subtle breathing scale during assembly
  float growScale = mix(0.68, 1.0, smoothstep(0.25, 6.0, tGyr));
  return vec4(localPos * growScale, armPeak);
}
`;

/**
 * Single-Galaxy 65,000-star evolution shader.
 */
export const GALAXY_STAR_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec4 a_disk;  // r, theta, z, compType
layout(location = 1) in vec4 a_clump; // clumpId, offX, offY, offZ
layout(location = 2) in vec4 a_props; // birthT, size, brightness, seed

uniform mat4 u_viewProj;
uniform mat4 u_model;
uniform vec3 u_camPos;
uniform float u_dpr;
uniform float u_u;
uniform float u_tGyr;
uniform float u_zoom;
uniform float u_aspectHeight;

uniform float u_armCount;
uniform float u_spiralTight;
uniform float u_barStrength;
uniform float u_ellipticity;
uniform float u_starFormation;
uniform vec3 u_diskTint;
uniform vec3 u_bulgeTint;
uniform float u_agnStrength;

out vec3 v_color;
out float v_alpha;

${GALAXY_EVOLUTION_GLSL}

void main() {
  float birthT = a_props.x;
  float sizeScale = a_props.y;
  float bright = a_props.z;
  float seed = a_props.w;
  float comp = a_disk.w;
  float r = a_disk.x;

  // Progressive star birth across 13.8 Gyr (gas exists before birth as faint blue filament)
  float born = smoothstep(birthT - 0.55, birthT + 0.35, u_tGyr);
  float protoGlow = smoothstep(0.05, 0.25, u_u) * (1.0 - smoothstep(0.6, 2.2, u_tGyr));
  float existence = max(born, protoGlow * 0.45);

  if (existence < 0.015) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  vec4 evolved = evalGalaxyPosition(
    a_disk, a_clump, u_tGyr, u_u,
    u_armCount, u_spiralTight, u_barStrength, u_ellipticity, 0.0
  );

  vec4 worldPos = u_model * vec4(evolved.xyz, 1.0);
  gl_Position = u_viewProj * worldPos;

  float dist = max(0.02, length(worldPos.xyz - u_camPos));
  float armPeak = evolved.w;

  // Smooth fade-in as camera approaches galaxy scale (still faintly shimmering at cosmic distance)
  float zoomVis = smoothstep(0.18, 0.62, u_zoom);
  if (zoomVis < 0.005) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  // Stellar population colors (richly separated: amber bulge, sapphire OB arms, rose H II)
  float lateAge = smoothstep(4.5, 13.5, u_tGyr);
  vec3 youngOB = mix(vec3(0.28, 0.62, 1.38), vec3(0.58, 0.82, 1.28), seed);
  vec3 hAlpha = mix(vec3(1.22, 0.18, 0.44), vec3(0.95, 0.26, 0.68), seed);
  vec3 diskWarm = mix(u_diskTint * 0.92, vec3(1.08, 0.84, 0.56), lateAge * 0.5 + (1.0 - r) * 0.42);
  vec3 bulgeCol = mix(vec3(1.18, 0.88, 0.52), u_bulgeTint * 1.12, lateAge * 0.7 + 0.3);

  vec3 col = diskWarm;
  float alpha = 0.042 * bright;
  float ptMul = 1.0;

  if (comp < 0.5) {
    // Bulge / Bar — silky amber-gold core with pinpoint cyan-white AGN flare at Cosmic Noon
    col = bulgeCol;
    float agnBoost = exp(-pow((u_tGyr - 2.6) / 1.35, 2.0)) * exp(-r * r * 140.0) * u_agnStrength;
    col = mix(col, vec3(1.4, 1.65, 2.35), clamp(agnBoost * 0.75, 0.0, 1.0));
    float coreFall = exp(-r * r * 18.0);
    alpha = (0.028 + 0.032 * coreFall + agnBoost * 0.14) * bright;
    ptMul = 0.9 + agnBoost * 0.65;
  } else if (comp < 1.5) {
    // General exponential disk
    col = mix(diskWarm, youngOB * 0.82, armPeak * 0.35 * u_starFormation);
    alpha = (0.026 + 0.034 * armPeak) * bright;
    ptMul = 0.82;
  } else if (comp < 2.5) {
    // Spiral-arm OB blue supergiants (crisp jewel-like sapphire knots)
    col = mix(diskWarm, youngOB, 0.52 + 0.48 * armPeak);
    float obStrength = mix(0.22, 1.12, armPeak) * (0.45 + 0.55 * u_starFormation);
    alpha = 0.052 * bright * obStrength * (1.0 - u_ellipticity * 0.75);
    ptMul = 0.9 + 0.45 * armPeak;
  } else if (comp < 3.5) {
    // H-alpha ionized emission knots (delicate ruby/magenta tracers along arms)
    col = hAlpha;
    float hMask = smoothstep(0.28, 0.82, armPeak) * smoothstep(1.8, 4.5, u_tGyr) * u_starFormation;
    alpha = 0.072 * bright * hMask * (1.0 - u_ellipticity * 0.9);
    ptMul = 1.18;
  } else {
    // Outer halo / globular clusters
    col = mix(vec3(0.86, 0.72, 0.52), vec3(0.62, 0.74, 0.94), seed);
    alpha = 0.028 * bright;
    ptMul = 0.78;
  }

  // Electric sapphire starbursts during early clump mergers (t < 2.4 Gyr)
  float mergerBurst = exp(-pow((u_tGyr - 1.35) / 1.05, 2.0));
  col = mix(col, vec3(0.45, 0.78, 1.42), protoGlow * 0.65 + mergerBurst * 0.22);

  alpha *= existence * zoomVis * mix(0.6, 1.0, smoothstep(0.5, 1.0, u_zoom));

  // Crisp pinpoint star scaling (prevents overlapping giant blobs!)
  float basePx = (sizeScale * ptMul * 1.15) * (u_aspectHeight * 0.0022) / max(0.18, dist);
  gl_PointSize = clamp(basePx * u_dpr, 0.95 * u_dpr, 4.2 * u_dpr);

  v_color = col;
  v_alpha = alpha;
}
`;

/**
 * Volumetric ISM splats for Single Galaxy:
 * mode 0 (absorptive): dark warm-umbrage dust lanes hugging inner concave spiral edges
 * mode 1 (additive): H-alpha rose nebulae, sapphire spiral haze, warm bulge/AGN glow
 */
export const GALAXY_SPLAT_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec4 a_disk;  // r, theta, z, kind
layout(location = 1) in vec4 a_clump;
layout(location = 2) in vec4 a_props; // birthT, size, opacity, seed

uniform mat4 u_viewProj;
uniform mat4 u_model;
uniform vec3 u_camPos;
uniform float u_dpr;
uniform float u_u;
uniform float u_tGyr;
uniform float u_zoom;
uniform float u_aspectHeight;
uniform float u_mode; // 0 = dust lanes (alpha blend), 1 = emissive nebulae (additive)

uniform float u_armCount;
uniform float u_spiralTight;
uniform float u_barStrength;
uniform float u_ellipticity;
uniform float u_starFormation;
uniform vec3 u_diskTint;
uniform vec3 u_bulgeTint;
uniform float u_agnStrength;

out vec3 v_color;
out float v_alpha;

${GALAXY_EVOLUTION_GLSL}

void main() {
  float kind = a_disk.w;
  bool isDust = kind < 0.5;
  if ((u_mode < 0.5 && !isDust) || (u_mode > 0.5 && isDust)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  float zoomVis = smoothstep(0.24, 0.72, u_zoom);
  if (zoomVis < 0.01) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  // Offset dust lanes slightly inward along concave spiral edge for authentic shock-front look
  float phaseOff = isDust ? 0.34 : 0.0;
  vec4 evolved = evalGalaxyPosition(
    a_disk, a_clump, u_tGyr, u_u,
    u_armCount, u_spiralTight, u_barStrength, u_ellipticity, phaseOff
  );
  vec4 worldPos = u_model * vec4(evolved.xyz, 1.0);
  gl_Position = u_viewProj * worldPos;

  float dist = max(0.04, length(worldPos.xyz - u_camPos));
  float armPeak = evolved.w;
  float sizeScale = a_props.y;
  float baseOp = a_props.z;
  float seed = a_props.w;

  vec3 col = vec3(0.0);
  float alpha = 0.0;
  float worldRad = 0.048 * sizeScale;

  if (isDust) {
    // Dust enriches after first generations of supernovae (t > 1.8 Gyr)
    float dustReady = smoothstep(1.8, 5.2, u_tGyr) * (1.0 - u_ellipticity * 0.92);
    col = vec3(0.018, 0.009, 0.006); // deep warm umber extinction
    alpha = baseOp * (0.38 + 0.62 * armPeak) * dustReady * zoomVis * 0.72;
    worldRad = 0.044 * sizeScale;
  } else if (kind < 1.5) {
    // H-alpha rose emission nebulae
    float hReady = smoothstep(1.7, 4.4, u_tGyr) * u_starFormation * (1.0 - u_ellipticity * 0.9);
    col = mix(vec3(1.1, 0.16, 0.38), vec3(0.88, 0.24, 0.62), seed);
    alpha = baseOp * (0.14 + 0.86 * armPeak) * hReady * zoomVis * 0.075;
    worldRad = 0.036 * sizeScale;
  } else if (kind < 2.5) {
    // Soft sapphire spiral haze & proto-galactic cold gas
    float gasReady = smoothstep(0.06, 0.28, u_u);
    float settle = smoothstep(1.2, 4.0, u_tGyr);
    col = mix(vec3(0.14, 0.38, 0.92), u_diskTint * 0.58, settle);
    float mask = mix(0.65, 0.22 + 0.78 * armPeak, settle);
    alpha = baseOp * mask * gasReady * zoomVis * (0.048 + 0.024 * u_starFormation);
    worldRad = 0.072 * sizeScale;
  } else {
    // Warm diffuse bulge & Cosmic Noon AGN halo
    float agnPeak = exp(-pow((u_tGyr - 2.6) / 1.55, 2.0)) * u_agnStrength;
    float bulgeReady = smoothstep(0.5, 2.8, u_tGyr);
    col = mix(u_bulgeTint * 0.72, vec3(0.95, 1.18, 1.85), agnPeak * 0.58);
    alpha = baseOp * (0.042 * bulgeReady + 0.075 * agnPeak) * zoomVis;
    worldRad = (0.058 + 0.035 * agnPeak) * sizeScale;
  }

  float px = (worldRad * u_aspectHeight * 0.82) / max(0.08, dist);
  gl_PointSize = clamp(px * u_dpr, 4.0 * u_dpr, 110.0 * u_dpr);

  v_color = col;
  v_alpha = alpha;
}
`;

export const DUST_SPLAT_FS = `#version 300 es
precision highp float;
in vec3 v_color;
in float v_alpha;
out vec4 fragColor;

void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 > 1.0) discard;
  float fall = exp(-r2 * 2.8) * (1.0 - r2);
  fragColor = vec4(v_color, fall * v_alpha);
}
`;

/**
 * Miniature LOD disk shader rendered at each non-active featured galaxy node
 * inside the cosmic web so neighboring galaxies look like real tilted spirals.
 */
export const GALAXY_LOD_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec4 a_disk;  // r, theta, z, compType
layout(location = 1) in vec4 a_props; // birthT, size, bright, seed

uniform mat4 u_viewProj;
uniform mat4 u_model;
uniform vec3 u_camPos;
uniform float u_dpr;
uniform float u_tGyr;
uniform float u_aspectHeight;
uniform float u_fade;
uniform vec3 u_diskTint;
uniform vec3 u_bulgeTint;
uniform float u_armCount;
uniform float u_ellipticity;

out vec3 v_color;
out float v_alpha;

void main() {
  float r = a_disk.x;
  float theta = a_disk.y;
  float z = a_disk.z;
  float comp = a_disk.w;

  float rot = theta + (1.2 / (0.28 + r)) * (u_tGyr * 0.25);
  float phase = u_armCount * (rot + log(max(0.06, r)) / 0.38);
  rot -= sin(phase) * 0.35 * (1.0 - u_ellipticity);

  float puff = mix(1.0, 3.6, u_ellipticity);
  vec3 localPos = vec3(cos(rot) * r, z * puff, sin(rot) * r);
  vec4 worldPos = u_model * vec4(localPos, 1.0);
  gl_Position = u_viewProj * worldPos;

  float dist = max(0.2, length(worldPos.xyz - u_camPos));
  float form = smoothstep(0.65, 3.2, u_tGyr);
  vec3 col = comp < 0.5 ? u_bulgeTint * 1.2 : u_diskTint * 1.05;

  float basePx = (a_props.y * 1.55) * (u_aspectHeight * 0.004) / max(0.4, dist);
  gl_PointSize = clamp(basePx * u_dpr, 1.2 * u_dpr, 6.5 * u_dpr);

  v_color = col;
  v_alpha = 0.26 * a_props.z * form * u_fade;
}
`;

/**
 * HDR Bloom prefilter (soft-knee luminance threshold)
 */
export const BLOOM_PREFILTER_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_tex;
uniform float u_threshold;

void main() {
  vec3 c = texture(u_tex, v_uv).rgb;
  // Clamp NaN/inf and ultra-extreme spikes
  c = min(c, vec3(12.0));
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float soft = clamp((luma - u_threshold + 0.35) / 0.70, 0.0, 1.0);
  float contrib = max(luma - u_threshold, soft * soft * 0.35);
  contrib /= max(luma, 1e-4);
  fragColor = vec4(c * contrib, 1.0);
}
`;

/**
 * Dual-tap Kawase / Gaussian-like separable blur pass
 */
export const BLOOM_BLUR_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_tex;
uniform vec2 u_dir; // texelStep * axis

void main() {
  vec3 sum = texture(u_tex, v_uv).rgb * 0.227027;
  sum += texture(u_tex, v_uv + u_dir * 1.384615).rgb * 0.316216;
  sum += texture(u_tex, v_uv - u_dir * 1.384615).rgb * 0.316216;
  sum += texture(u_tex, v_uv + u_dir * 3.230769).rgb * 0.070270;
  sum += texture(u_tex, v_uv - u_dir * 3.230769).rgb * 0.070270;
  fragColor = vec4(sum, 1.0);
}
`;

/**
 * Final ACES Filmic Tone Mapping + Multi-Octave HDR Bloom Composite + IGN Dithering
 */
export const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_scene;
uniform sampler2D u_bloom1;
uniform sampler2D u_bloom2;
uniform sampler2D u_bloom3;
uniform sampler2D u_bloom4;
uniform float u_u;
uniform float u_bloomStrength;
uniform float u_exposure;

vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

// Interleaved gradient noise prevents 8-bit sky/nebula banding
float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

void main() {
  vec3 scene = texture(u_scene, v_uv).rgb;
  // Guard against any GPU half-float overflow / NaN turning a peak pixel black
  scene = vec3(
    !(scene.r >= 0.0) ? 1.5 : min(scene.r, 12.0),
    !(scene.g >= 0.0) ? 1.5 : min(scene.g, 12.0),
    !(scene.b >= 0.0) ? 1.5 : min(scene.b, 12.0)
  );
  vec3 bloom =
    texture(u_bloom1, v_uv).rgb * 0.42 +
    texture(u_bloom2, v_uv).rgb * 0.32 +
    texture(u_bloom3, v_uv).rgb * 0.22 +
    texture(u_bloom4, v_uv).rgb * 0.14;
  bloom = clamp(bloom, vec3(0.0), vec3(8.0));

  // Extra radiant flare right around the Big Bang singularity
  float bangBoost = 1.0 + 0.55 * exp(-u_u * 35.0);
  vec3 hdr = (scene + bloom * u_bloomStrength * bangBoost) * u_exposure;

  // Subtle vignette to frame the cosmos softly
  vec2 q = v_uv - 0.5;
  hdr *= 1.0 - dot(q, q) * 0.28;

  vec3 mapped = acesFilm(hdr);
  // Linear -> sRGB gamma encoding
  vec3 srgb = pow(max(vec3(0.0), mapped), vec3(1.0 / 2.2));
  srgb += (ign(gl_FragCoord.xy) - 0.5) / 255.0;

  fragColor = vec4(srgb, 1.0);
}
`;
