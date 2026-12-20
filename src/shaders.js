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
uniform float u_nurseryZoom; // 0 = galaxy, 1 = star nursery
uniform vec4 u_band;       // x=Optical, y=Infrared, z=X-Ray/Radio, w=Dark Matter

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

  float wOpt = u_band.x;
  float wIR  = u_band.y;
  float wXR  = u_band.z;
  float wDM  = u_band.w;

  // Deep cosmic void backdrop per telescope band
  vec3 col =
    vec3(0.0025, 0.0038, 0.0095) * wOpt +
    vec3(0.0052, 0.0026, 0.0016) * wIR +
    vec3(0.0015, 0.0023, 0.0066) * wXR +
    vec3(0.0020, 0.0018, 0.0086) * wDM;

  // Crisp circular pinpoint background stars (zero blocky voxel artifacts)
  float starBandGain = wOpt * 1.0 + wIR * 1.05 + wXR * 0.28 + wDM * 0.12;
  {
    vec3 p1 = dir * 165.0;
    vec3 cell1 = floor(p1);
    vec3 f1 = fract(p1) - 0.5;
    float r1 = hash31(cell1);
    if (r1 > 0.992) {
      vec3 j1 = vec3(hash31(cell1 + 11.3), hash31(cell1 + 27.1), hash31(cell1 + 41.7)) - 0.5;
      float d = length(f1 - j1 * 0.45);
      float sB = smoothstep(0.14, 0.015, d) * smoothstep(0.992, 1.0, r1);
      float t = hash31(cell1 + 19.7);
      vec3 sOpt = mix(vec3(0.66, 0.80, 1.0), vec3(1.0, 0.86, 0.68), t);
      vec3 sIR  = mix(vec3(1.08, 0.72, 0.34), vec3(1.18, 0.52, 0.20), t);
      vec3 sXR  = mix(vec3(0.55, 0.90, 1.25), vec3(0.92, 0.74, 1.20), t);
      vec3 sDM  = mix(vec3(0.45, 0.52, 0.95), vec3(0.62, 0.74, 1.05), t);
      vec3 sCol = sOpt * wOpt + sIR * wIR + sXR * wXR + sDM * wDM;
      col += sCol * sB * 0.62 * starBandGain * smoothstep(0.12, 0.28, u_u);
    }

    vec3 p2 = dir * 320.0;
    vec3 cell2 = floor(p2);
    vec3 f2 = fract(p2) - 0.5;
    float r2 = hash31(cell2 + 73.1);
    if (r2 > 0.988) {
      float d = length(f2);
      float sB = smoothstep(0.12, 0.012, d) * smoothstep(0.988, 1.0, r2);
      float t = hash31(cell2 + 5.9);
      vec3 sOpt = mix(vec3(0.75, 0.84, 1.0), vec3(1.0, 0.92, 0.82), t);
      vec3 sIR  = mix(vec3(1.05, 0.68, 0.32), vec3(1.15, 0.56, 0.24), t);
      vec3 sXR  = mix(vec3(0.52, 0.86, 1.22), vec3(0.86, 0.68, 1.18), t);
      vec3 sDM  = vec3(0.48, 0.56, 0.96);
      vec3 sCol = sOpt * wOpt + sIR * wIR + sXR * wXR + sDM * wDM;
      col += sCol * sB * 0.34 * starBandGain * smoothstep(0.14, 0.32, u_u);
    }

    // Infrared-only distant dusty proto-galaxy / CIB specks
    if (wIR > 0.01) {
      vec3 p3 = dir * 94.0;
      vec3 cell3 = floor(p3);
      vec3 f3 = fract(p3) - 0.5;
      float r3 = hash31(cell3 + 117.3);
      if (r3 > 0.978) {
        vec3 j3 = vec3(hash31(cell3 + 3.1), hash31(cell3 + 9.7), hash31(cell3 + 21.4)) - 0.5;
        float d = length(f3 - j3 * 0.5);
        float sB = smoothstep(0.24, 0.02, d) * smoothstep(0.978, 1.0, r3);
        vec3 cibSpeck = mix(vec3(0.85, 0.30, 0.08), vec3(1.18, 0.68, 0.20), hash31(cell3 + 41.2));
        col += cibSpeck * sB * 0.28 * wIR * smoothstep(0.14, 0.34, u_u);
      }
    }
  }

  float scaleDim = max(u_zoom, u_nurseryZoom);

  // Primordial Big Bang plasma flash (u < 0.09)
  float plasmaEnv = 1.0 - smoothstep(0.015, 0.11, u_u);
  if (plasmaEnv > 0.001) {
    float rScreen = length(ndc * vec2(u_resolution.x / max(1.0, u_resolution.y), 1.0));
    float bangFlash = exp(-u_u * 40.0);
    float core = exp(-rScreen * rScreen * mix(1.35, 0.42, clamp(u_u * 8.0, 0.0, 1.0)));
    float n1 = fbm(dir * 3.8 + vec3(0.0, 0.0, u_timeSec * 0.06));
    float n2 = fbm(dir * 8.6 - vec3(u_timeSec * 0.04, 0.0, 0.0));
    float ripples = 0.5 + 0.5 * sin(rScreen * 11.0 - u_u * 85.0 + n1 * 3.0);
    float mixN = smoothstep(0.28, 0.72, n1 + n2 * 0.32);
    float coreMix = core * (0.42 + 0.58 * bangFlash);

    vec3 pOpt = mix(vec3(0.16, 0.34, 0.82), vec3(1.05, 0.38, 0.10), mixN);
    pOpt = mix(pOpt, vec3(1.65, 1.32, 0.92), coreMix);

    vec3 pIR = mix(vec3(0.32, 0.08, 0.03), vec3(1.08, 0.36, 0.09), mixN);
    pIR = mix(pIR, vec3(1.52, 0.86, 0.28), coreMix);

    // X-Ray/Radio cyan-magenta bremsstrahlung plasma
    vec3 pXR = mix(vec3(0.08, 0.52, 1.02), vec3(0.92, 0.22, 0.88), mixN);
    pXR = mix(pXR, vec3(1.22, 1.52, 1.88), coreMix);

    // Dark Matter primordial indigo-violet perturbation glow
    vec3 pDM = mix(vec3(0.06, 0.06, 0.28), vec3(0.30, 0.14, 0.76), mixN);
    pDM = mix(pDM, vec3(0.56, 0.76, 1.32), coreMix);

    vec3 pCol = pOpt * wOpt + pIR * wIR + pXR * wXR + pDM * wDM;
    pCol *= (0.45 + 0.55 * ripples * 0.42 + 0.58 * core);

    col += pCol * plasmaEnv * (0.48 + 0.95 * bangFlash) * (1.0 - 0.55 * scaleDim);
  }

  // Recombination / CMB acoustic decoupling sphere (u in [0.05, 0.22])
  float cmbEnv = smoothstep(0.045, 0.095, u_u) * (1.0 - smoothstep(0.115, 0.24, u_u));
  if (cmbEnv > 0.001) {
    float aniso = fbm(dir * 5.8 + vec3(1.7, 2.3, 4.1));
    float fine = fbm(dir * 15.0 + vec3(4.2, 1.1, 8.7));
    float micro = noise3(dir * 30.0 + vec3(2.1, 5.4, 1.3));
    float dT = (aniso * 0.62 + fine * 0.28 + micro * 0.10) - 0.49;
    float s1 = smoothstep(-0.22, -0.04, dT);
    float s2 = smoothstep(-0.07, 0.05, dT);
    float s3 = smoothstep(0.02, 0.14, dT);
    float s4 = smoothstep(0.11, 0.24, dT);

    // Rich high-contrast Planck-inspired sapphire / cyan / amber-gold temperature map
    vec3 cmbOpt = mix(vec3(0.02, 0.08, 0.32), vec3(0.07, 0.34, 0.68), s1);
    cmbOpt = mix(cmbOpt, vec3(0.46, 0.22, 0.07), s2);
    cmbOpt = mix(cmbOpt, vec3(1.08, 0.56, 0.12), s3);
    cmbOpt = mix(cmbOpt, vec3(1.32, 0.88, 0.34), s4);
    float cool = smoothstep(0.108, 0.225, u_u);
    cmbOpt = mix(cmbOpt, vec3(0.16, 0.035, 0.025), cool * 0.78);

    // Infrared warm CIB/CMB amber dusting
    vec3 cmbIR = mix(vec3(0.08, 0.02, 0.01), vec3(0.38, 0.11, 0.03), s1);
    cmbIR = mix(cmbIR, vec3(0.76, 0.28, 0.06), s2);
    cmbIR = mix(cmbIR, vec3(1.18, 0.62, 0.16), s3);
    cmbIR = mix(cmbIR, vec3(1.42, 0.92, 0.34), s4);
    cmbIR = mix(cmbIR, vec3(0.24, 0.06, 0.02), cool * 0.65);

    // X-Ray/Radio 21-cm / synchrotron-tinted ripples
    float r21 = 0.5 + 0.5 * sin(aniso * 26.0 + fine * 8.0);
    vec3 cmbXR = mix(vec3(0.015, 0.028, 0.11), vec3(0.08, 0.44, 0.76), s1);
    cmbXR = mix(cmbXR, vec3(0.58, 0.18, 0.72), s2);
    cmbXR = mix(cmbXR, vec3(0.24, 0.78, 1.15), s3);
    cmbXR = mix(cmbXR, vec3(1.05, 0.72, 1.32), s4);
    cmbXR *= (0.76 + 0.36 * r21);

    // Dark Matter primordial potential-well map
    vec3 cmbDM = mix(vec3(0.015, 0.018, 0.09), vec3(0.12, 0.10, 0.44), s1);
    cmbDM = mix(cmbDM, vec3(0.26, 0.16, 0.68), s2);
    cmbDM = mix(cmbDM, vec3(0.30, 0.52, 0.98), s3);
    cmbDM = mix(cmbDM, vec3(0.52, 0.80, 1.24), s4);

    vec3 cmbCol = cmbOpt * wOpt + cmbIR * wIR + cmbXR * wXR + cmbDM * wDM;
    col += cmbCol * cmbEnv * 0.62 * (1.0 - 0.45 * scaleDim);
  }

  // Subtle ambient deep-space gradient during mature cosmic web
  float lateEnv = smoothstep(0.24, 0.55, u_u);
  float amb = fbm(dir * 2.4 + vec3(3.1, 0.4, 2.7));
  float nurDim = 1.0 - 0.55 * u_nurseryZoom;
  vec3 ambOpt = vec3(0.008, 0.014, 0.034) * amb;
  vec3 ambIR  = vec3(0.036, 0.014, 0.004) * pow(max(amb, 1e-4), 1.3);
  vec3 ambXR  = vec3(0.005, 0.010, 0.026) * amb;
  vec3 ambDM  = vec3(0.008, 0.006, 0.030) * amb;
  if (wDM > 0.01) {
    // Faint gravitational-potential / BAO acoustic mesh ripples
    float pField = fbm(dir * 4.2 + vec3(1.2, 3.4, 0.7));
    float ring1 = pow(max(1e-4, 0.5 + 0.5 * sin(pField * 28.0)), 6.0);
    float ring2 = pow(max(1e-4, 0.5 + 0.5 * sin(fbm(dir * 6.8) * 18.0 + 1.5)), 5.0);
    ambDM += mix(vec3(0.014, 0.018, 0.072), vec3(0.032, 0.068, 0.145), ring2) * (0.45 * ring1 + 0.35 * ring2) * (1.0 - 0.65 * u_zoom);
  }
  col += (ambOpt * wOpt + ambIR * wIR + ambXR * wXR + ambDM * wDM) * lateEnv * (1.0 - 0.35 * u_zoom) * nurDim;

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
uniform float u_nurseryZoom;
uniform vec4 u_band;
uniform float u_aspectHeight;

out vec3 v_color;
out float v_alpha;

void main() {
  float nurseryFade = 1.0 - smoothstep(0.15, 0.72, u_nurseryZoom);
  if (nurseryFade < 0.005) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  float wOpt = u_band.x;
  float wIR  = u_band.y;
  float wXR  = u_band.z;
  float wDM  = u_band.w;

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
  float dNoon = (u_u - 0.56) / 0.22;
  float noonPeak = exp(-dNoon * dNoon);
  float highZProto = smoothstep(0.18, 0.28, u_u) * (1.0 - smoothstep(0.46, 0.62, u_u));
  float lateAge = smoothstep(0.58, 1.0, u_u);

  // 1. Optical (preserved exact broadband starlight)
  vec3 plasmaCol = mix(vec3(0.95, 0.45, 0.16), vec3(1.35, 1.05, 0.68), clamp(0.5 + delta * 0.22, 0.0, 1.0));
  vec3 dmCol = mix(vec3(0.08, 0.16, 0.46), vec3(0.24, 0.44, 0.92), isFilament);
  vec3 dawnCol = mix(vec3(0.22, 0.56, 1.05), vec3(0.68, 0.92, 1.38), isNode);
  vec3 webCol = mix(vec3(0.18, 0.36, 0.88), vec3(0.42, 0.68, 1.18), isFilament);
  vec3 clusterCol = mix(vec3(0.92, 0.86, 1.12), vec3(1.28, 0.86, 0.48), lateAge * 0.78 + seed * 0.16);

  vec3 colOpt = mix(dmCol, webCol, dawnIgnite);
  colOpt = mix(colOpt, dawnCol, exp(-pow((u_u - 0.26) / 0.11, 2.0)) * (0.45 + 0.55 * isNode));
  colOpt = mix(colOpt, clusterCol, isNode * (0.52 + 0.48 * dawnIgnite));
  colOpt = mix(colOpt, plasmaCol, earlyPlasma * 0.75);
  colOpt *= (1.0 + 0.28 * noonPeak * (isFilament + isNode));

  // 2. Infrared (warm dusty ember filaments + glowing high-z proto-galaxy beacons)
  vec3 irFil = mix(vec3(0.36, 0.12, 0.04), vec3(1.08, 0.46, 0.14), isFilament);
  vec3 irNode = mix(vec3(1.32, 0.62, 0.18), vec3(1.58, 0.92, 0.30), highZProto * 0.75 + seed * 0.25);
  vec3 colIR = mix(irFil, irNode, isNode);
  colIR = mix(colIR, vec3(1.42, 0.72, 0.24), earlyPlasma * 0.55);
  colIR *= (1.0 + 0.55 * highZProto * isNode + 0.25 * noonPeak * isFilament);

  // 3. X-Ray / Radio (shock-heated synchrotron filaments + electric cyan-violet ICM/AGN nodes)
  vec3 xrFil = mix(vec3(0.18, 0.36, 0.95), vec3(0.96, 0.34, 0.58), clamp(seed * 0.65 + 0.35 * sin(delta * 2.2), 0.0, 1.0));
  vec3 xrNode = mix(vec3(0.45, 0.92, 1.48), vec3(1.05, 0.88, 1.65), noonPeak * 0.65 + seed * 0.25);
  vec3 colXR = mix(xrFil * (0.5 + 0.65 * isFilament), xrNode, isNode);
  colXR = mix(colXR, vec3(0.75, 0.96, 1.52), earlyPlasma * 0.45);
  colXR *= (1.0 + 0.65 * noonPeak * isNode);

  // 4. Dark Matter (sapphire-indigo-violet-cyan Zel'dovich gravitational density ramp)
  vec3 dmSheet = vec3(0.08, 0.08, 0.38);
  vec3 dmFil = vec3(0.28, 0.20, 0.88);
  vec3 dmHalo = vec3(0.56, 0.84, 1.42);
  vec3 colDM = mix(dmSheet, dmFil, smoothstep(-0.1, 1.1, delta));
  colDM = mix(colDM, dmHalo, smoothstep(1.2, 2.8, delta));

  vec3 col = colOpt * wOpt + colIR * wIR + colXR * wXR + colDM * wDM;

  // Keep discrete particles very subtle during CMB in Optical; bypass veil proportionally in Dark Matter!
  float cmbVeil = smoothstep(0.08, 0.19, u_u);
  float dmEarly = smoothstep(0.015, 0.06, u_u);
  float veil = mix(0.14 + 0.86 * cmbVeil, 0.72 + 0.28 * dmEarly, wDM);
  float darkAgeScale = mix(mix(1.0, 0.42, darkAges * (1.0 - isNode * 0.5)), 1.0, wDM);

  float baseAlpha = 0.055 + 0.16 * isFilament + 0.22 * isNode;
  // Void dimming relaxes slightly in Dark Matter so cosmic sheets stay visible
  float voidKeep = mix(0.22, 0.46, wDM) * (1.0 - 0.55 * wXR);
  baseAlpha *= mix(1.0, voidKeep, isVoid * max(dawnIgnite, wDM));
  baseAlpha *= darkAgeScale * veil;
  baseAlpha *= (1.0 + 0.45 * wIR * highZProto * isNode);
  baseAlpha *= (1.0 + 0.38 * wXR * noonPeak * isNode);
  baseAlpha *= (1.0 + 0.18 * wDM * (0.4 + 0.6 * isFilament + 0.4 * isNode));
  baseAlpha *= (0.72 + 0.28 * seed) * radFade * zoomDim * centerClear * nurseryFade;

  // Hide very faint particles for performance & cleanliness
  if (baseAlpha < 0.004 || clip.w <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  float pSize = (1.05 + isFilament * 0.95 + isNode * 1.45 + seed * 0.55);
  pSize += wIR * highZProto * isNode * 0.75 + wXR * noonPeak * isNode * 0.85;
  float persp = (u_aspectHeight * 0.052) / max(1.8, dist);
  gl_PointSize = clamp(pSize * persp * u_dpr, 1.05 * u_dpr, 8.2 * u_dpr);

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
  float safeAlpha = !(v_alpha >= 0.0) ? 0.0 : clamp(v_alpha, 0.0, 1.0);
  float a = (core * 0.68 + halo * 0.32) * safeAlpha;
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
uniform float u_nurseryZoom;
uniform vec4 u_band;
uniform float u_aspectHeight;

out vec3 v_color;
out float v_alpha;

void main() {
  float nurseryFade = 1.0 - smoothstep(0.15, 0.72, u_nurseryZoom);
  if (nurseryFade < 0.005) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  float wOpt = u_band.x;
  float wIR  = u_band.y;
  float wXR  = u_band.z;
  float wDM  = u_band.w;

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
  float highZ = smoothstep(0.18, 0.28, u_u) * (1.0 - smoothstep(0.48, 0.65, u_u));
  float webGlow = smoothstep(0.16, 0.48, u_u);
  float dmGlow = smoothstep(0.02, 0.10, u_u);
  float noonWarm = exp(-pow((u_u - 0.58) / 0.24, 2.0)) * isHalo;

  // 1. Optical (exact preserved colors)
  vec3 colOpt = vec3(0.11, 0.20, 0.58) * (0.62 + 0.55 * isFil) * webGlow;
  colOpt = mix(colOpt, vec3(0.16, 0.64, 0.96), reion * 0.85);
  colOpt += vec3(0.68, 0.38, 0.16) * noonWarm * 0.42;

  // 2. Infrared (warm dusty PAH ember filaments & soft dust-obscured starburst glow)
  vec3 colIR = vec3(0.48, 0.16, 0.05) * (0.55 + 0.65 * isFil) * webGlow;
  colIR = mix(colIR, vec3(1.02, 0.44, 0.12), (reion * 0.72 + highZ * isHalo * 0.45));
  colIR += vec3(1.05, 0.56, 0.16) * noonWarm * 0.38;

  // 3. X-Ray / Radio (superheated cyan-violet-white ICM halos + shock-heated synchrotron WHIM bridges)
  vec3 whimSynch = mix(vec3(0.16, 0.42, 0.98), vec3(0.92, 0.28, 0.52), clamp(0.35 + 0.65 * sin(seed * 24.0 + delta), 0.0, 1.0));
  vec3 icmCol = mix(vec3(0.28, 0.82, 1.48), vec3(0.84, 0.52, 1.42), seed * 0.45);
  vec3 colXR = whimSynch * (0.65 + 0.85 * isFil) * webGlow;
  colXR = mix(colXR, icmCol, isHalo * (0.72 + 0.28 * webGlow));

  // 4. Dark Matter (deep indigo-violet-cyan NFW halo potential wells & cosmic sheets)
  vec3 colDM = mix(vec3(0.08, 0.07, 0.36), vec3(0.30, 0.22, 0.92), isFil) * dmGlow;
  colDM = mix(colDM, vec3(0.48, 0.76, 1.32), isHalo * 0.78 * dmGlow);

  vec3 col = colOpt * wOpt + colIR * wIR + colXR * wXR + colDM * wDM;

  float alphaOpt = 0.026 * isFil * webGlow + 0.048 * reion + 0.028 * isHalo * webGlow;
  float alphaIR  = 0.028 * isFil * webGlow + 0.042 * isHalo * (highZ * 0.7 + webGlow * 0.45);
  float alphaXR  = 0.038 * isFil * webGlow + 0.068 * isHalo * (0.4 + 0.6 * webGlow);
  float alphaDM  = (0.032 * isFil + 0.056 * isHalo) * dmGlow;

  float alpha = alphaOpt * wOpt + alphaIR * wIR + alphaXR * wXR + alphaDM * wDM;
  alpha *= radFade * zoomFade * centerClear * nurseryFade * (0.65 + 0.35 * seed);

  if (alpha < 0.002 || clip.w <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  float worldRadius = (4.8 + 4.2 * reion + 3.2 * wXR * isHalo + 2.4 * wDM * isHalo) * sizeScale * u_aVis;
  float px = (worldRadius * u_aspectHeight * 0.72) / max(3.0, dist);
  gl_PointSize = clamp(px * u_dpr, 6.0 * u_dpr, 138.0 * u_dpr);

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
  vec3 safeCol = vec3(
    !(v_color.r >= 0.0) ? 0.0 : min(v_color.r, 4.0),
    !(v_color.g >= 0.0) ? 0.0 : min(v_color.g, 4.0),
    !(v_color.b >= 0.0) ? 0.0 : min(v_color.b, 4.0)
  );
  float safeAlpha = !(v_alpha >= 0.0) ? 0.0 : clamp(v_alpha, 0.0, 1.0);
  float a = fall * safeAlpha;
  fragColor = vec4(safeCol * a, a);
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
uniform float u_nurseryZoom;
uniform vec4 u_band;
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

  float wOpt = u_band.x;
  float wIR  = u_band.y;
  float wXR  = u_band.z;
  float wDM  = u_band.w;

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

  float dist = max(1e-4, length(worldPos.xyz - u_camPos));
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

  // Multi-wavelength transformations
  vec3 colOut = col * wOpt;
  float alphaMul = wOpt;

  if (wIR > 0.001) {
    float earlyDusty = 1.0 - smoothstep(1.8, 3.6, u_tGyr);
    vec3 irCol = mix(vec3(1.18, 0.76, 0.40), vec3(1.45, 0.78, 0.28), clamp(armPeak * 0.65 + seed * 0.35, 0.0, 1.0));
    float irGain = 0.92;
    if (comp >= 1.5 && comp < 3.5) {
      // Pierced dust-embedded OB & H II starburst knots
      irCol = mix(vec3(1.45, 0.78, 0.28), vec3(1.35, 0.48, 0.22), comp > 2.5 ? 0.65 : 0.25);
      irGain = 1.55 + 0.65 * earlyDusty;
      ptMul = max(ptMul, mix(ptMul, ptMul * 1.25, wIR));
    } else if (comp < 0.5) {
      irCol = mix(vec3(1.22, 0.84, 0.48), vec3(1.52, 0.92, 0.36), earlyDusty * 0.5 + 0.2);
      irGain = 1.08;
    }
    colOut += irCol * wIR;
    alphaMul += irGain * wIR;
  }

  if (wXR > 0.001) {
    // Sparse pinpoint HMXB / ULX X-ray binaries along spiral arms
    float isHMXB = step(0.990, fract(seed * 73.137 + a_disk.y * 19.31 + r * 41.7));
    float xrBinary = ((comp >= 1.5 && comp < 3.5) ? 1.0 : 0.0) * isHMXB * (0.45 + 0.55 * armPeak);
    float xrAGN = comp < 0.5 ? exp(-((u_tGyr - 2.6) * (u_tGyr - 2.6)) / (1.55 * 1.55)) * exp(-r * r * 110.0) * u_agnStrength : 0.0;
    vec3 xrBase = vec3(0.32, 0.48, 0.98);
    vec3 xrSpark = vec3(0.85, 1.45, 1.98);
    vec3 xrCol = mix(xrBase, xrSpark, clamp(xrBinary + xrAGN * 1.6, 0.0, 1.0));
    float xrGain = 0.16 + xrBinary * 3.8 + xrAGN * 2.8;
    colOut += xrCol * wXR;
    alphaMul += xrGain * wXR;
    ptMul += wXR * (xrBinary * 1.35 + xrAGN * 1.1);
  }

  if (wDM > 0.001) {
    // Subtle spectral ghost trace so galaxy orientation remains legible inside DM halo
    colOut += vec3(0.36, 0.46, 0.95) * wDM;
    alphaMul += 0.065 * wDM;
  }

  alpha *= alphaMul * existence * zoomVis * mix(0.6, 1.0, smoothstep(0.5, 1.0, u_zoom));
  alpha *= mix(1.0, 0.62 * smoothstep(0.004, 0.035, dist), u_nurseryZoom);

  if (alpha < 0.0005) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  // Crisp pinpoint star scaling (prevents overlapping giant blobs!)
  float basePx = (sizeScale * ptMul * 1.15) * (u_aspectHeight * 0.0022) / max(0.18, dist);
  gl_PointSize = clamp(basePx * u_dpr, 0.95 * u_dpr, mix(4.2, 5.2, clamp(wIR + wXR, 0.0, 1.0)) * u_dpr);

  v_color = colOut;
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
uniform float u_nurseryZoom;
uniform vec4 u_band;
uniform float u_aspectHeight;
uniform float u_mode; // 0 = dust lanes (alpha blend), 1 = emissive nebulae / IR PAH dust (additive)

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
  float wOpt = u_band.x;
  float wIR  = u_band.y;
  float wXR  = u_band.z;
  float wDM  = u_band.w;

  float kind = a_disk.w;
  bool isDust = kind < 0.5;
  // In mode 0 (absorptive dust), skip non-dust splats.
  // In mode 1 (additive), keep dust splats when Infrared > 0.01 so they glow as PAH thermal dust!
  if ((u_mode < 0.5 && !isDust) || (u_mode > 0.5 && isDust && wIR <= 0.01)) {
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
    if (u_mode < 0.5) {
      // Absorptive extinction in Optical; completely transparent in IR, X-Ray/Radio, Dark Matter
      float dustTrans = max(0.0, 1.0 - wIR - wXR * 0.92 - wDM * 0.98);
      col = vec3(0.018, 0.009, 0.006); // deep warm umber extinction
      alpha = baseOp * (0.38 + 0.62 * armPeak) * dustReady * zoomVis * 0.72 * dustTrans;
      worldRad = 0.044 * sizeScale;
    } else {
      // JWST / ALMA warm golden-amber-coral PAH thermal dust emission in Infrared!
      float earlyGas = smoothstep(0.6, 2.2, u_tGyr) * (1.0 - u_ellipticity * 0.85);
      col = mix(vec3(1.38, 0.48, 0.14), vec3(1.58, 0.88, 0.28), armPeak * 0.65 + seed * 0.35);
      alpha = baseOp * (0.28 + 0.72 * armPeak) * max(dustReady, earlyGas * 0.45) * zoomVis * 0.115 * wIR;
      worldRad = 0.046 * sizeScale;
    }
  } else if (kind < 1.5) {
    // H-alpha rose emission nebulae
    float hReady = smoothstep(1.7, 4.4, u_tGyr) * u_starFormation * (1.0 - u_ellipticity * 0.9);
    vec3 colOpt = mix(vec3(1.1, 0.16, 0.38), vec3(0.88, 0.24, 0.62), seed);
    vec3 colIR  = mix(vec3(1.42, 0.60, 0.18), vec3(1.35, 0.40, 0.16), seed);
    vec3 colXR  = mix(vec3(0.38, 0.92, 1.48), vec3(0.95, 0.34, 0.82), seed);
    vec3 colDM  = vec3(0.28, 0.32, 0.86);
    col = colOpt * wOpt + colIR * wIR + colXR * wXR + colDM * wDM;
    float bandGain = wOpt * 1.0 + wIR * 1.35 + wXR * 0.65 + wDM * 0.04;
    alpha = baseOp * (0.14 + 0.86 * armPeak) * hReady * zoomVis * 0.075 * bandGain;
    worldRad = 0.036 * sizeScale;
  } else if (kind < 2.5) {
    // Soft sapphire spiral haze & proto-galactic cold gas; puffs into hot X-ray corona in wXR
    float gasReady = smoothstep(0.06, 0.28, u_u);
    float settle = smoothstep(1.2, 4.0, u_tGyr);
    vec3 colOpt = mix(vec3(0.14, 0.38, 0.92), u_diskTint * 0.58, settle);
    vec3 colIR  = mix(vec3(0.88, 0.34, 0.10), vec3(1.18, 0.58, 0.20), settle * 0.65);
    vec3 colXR  = mix(vec3(0.32, 0.62, 1.38), vec3(0.68, 0.40, 1.28), seed * 0.55);
    vec3 colDM  = vec3(0.24, 0.28, 0.78);
    col = colOpt * wOpt + colIR * wIR + colXR * wXR + colDM * wDM;
    float mask = mix(0.65, 0.22 + 0.78 * armPeak, settle);
    float xrCorona = mix(mask, 0.55 + 0.45 * (1.0 - a_disk.x * 0.5), wXR);
    float bandGain = wOpt * 1.0 + wIR * 1.15 + wXR * 0.52 + wDM * 0.06;
    alpha = baseOp * xrCorona * gasReady * zoomVis * (0.048 + 0.024 * u_starFormation) * bandGain;
    worldRad = (0.072 + 0.065 * wXR) * sizeScale;
  } else {
    // Warm diffuse bulge & Cosmic Noon AGN halo
    float agnPeak = exp(-pow((u_tGyr - 2.6) / 1.55, 2.0)) * u_agnStrength;
    float bulgeReady = smoothstep(0.5, 2.8, u_tGyr);
    vec3 colOpt = mix(u_bulgeTint * 0.72, vec3(0.95, 1.18, 1.85), agnPeak * 0.58);
    vec3 colIR  = mix(vec3(1.15, 0.62, 0.22), vec3(1.48, 0.92, 0.36), agnPeak * 0.65);
    vec3 colXR  = mix(vec3(0.38, 0.78, 1.48), vec3(0.95, 0.52, 1.55), 0.35 + 0.45 * seed);
    vec3 colDM  = vec3(0.32, 0.38, 0.88);
    col = colOpt * wOpt + colIR * wIR + colXR * wXR + colDM * wDM;
    float bandAlpha =
      (0.042 * bulgeReady + 0.075 * agnPeak) * (wOpt + wIR * 1.08) +
      (0.018 * bulgeReady + 0.095 * agnPeak) * wXR +
      0.004 * bulgeReady * wDM;
    alpha = baseOp * bandAlpha * zoomVis;
    worldRad = (0.058 + 0.035 * agnPeak + 0.028 * wXR * agnPeak) * sizeScale;
  }

  alpha *= mix(1.0, 0.26, u_nurseryZoom);

  float px = (worldRad * u_aspectHeight * 0.82) / max(0.08, dist);
  gl_PointSize = clamp(px * u_dpr, 4.0 * u_dpr, mix(110.0, 130.0, clamp(wXR, 0.0, 1.0)) * u_dpr);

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
  vec3 safeCol = vec3(
    !(v_color.r >= 0.0) ? 0.0 : min(v_color.r, 4.0),
    !(v_color.g >= 0.0) ? 0.0 : min(v_color.g, 4.0),
    !(v_color.b >= 0.0) ? 0.0 : min(v_color.b, 4.0)
  );
  float safeAlpha = !(v_alpha >= 0.0) ? 0.0 : clamp(v_alpha, 0.0, 1.0);
  fragColor = vec4(safeCol, fall * safeAlpha);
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
uniform float u_u;
uniform float u_tGyr;
uniform float u_aspectHeight;
uniform float u_fade;
uniform float u_nurseryZoom;
uniform vec4 u_band;
uniform vec3 u_diskTint;
uniform vec3 u_bulgeTint;
uniform float u_armCount;
uniform float u_ellipticity;

out vec3 v_color;
out float v_alpha;

void main() {
  float nurseryFade = 1.0 - smoothstep(0.15, 0.72, u_nurseryZoom);
  if (nurseryFade < 0.005) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  float wOpt = u_band.x;
  float wIR  = u_band.y;
  float wXR  = u_band.z;
  float wDM  = u_band.w;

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
  float highZ = smoothstep(0.18, 0.28, u_u) * (1.0 - smoothstep(0.46, 0.62, u_u));
  float dNoon = (u_u - 0.56) / 0.22;
  float noonPeak = exp(-dNoon * dNoon);

  vec3 colOpt = comp < 0.5 ? u_bulgeTint * 1.2 : u_diskTint * 1.05;
  vec3 colIR  = comp < 0.5 ? vec3(1.52, 0.90, 0.32) : vec3(1.22, 0.52, 0.16);
  vec3 colXR  = comp < 0.5 ? vec3(0.68, 1.08, 1.68) : vec3(0.28, 0.48, 0.96);
  vec3 colDM  = vec3(0.32, 0.38, 0.88);
  vec3 col = colOpt * wOpt + colIR * wIR + colXR * wXR + colDM * wDM;

  float bandGain =
    wOpt * 1.0 +
    wIR * (1.05 + 0.55 * highZ) +
    wXR * (comp < 0.5 ? (0.85 + 1.15 * noonPeak) : 0.28) +
    wDM * 0.04;

  float basePx = (a_props.y * (1.55 + wXR * (comp < 0.5 ? 0.65 * noonPeak : 0.0))) * (u_aspectHeight * 0.004) / max(0.4, dist);
  gl_PointSize = clamp(basePx * u_dpr, 1.2 * u_dpr, 7.5 * u_dpr);

  v_color = col;
  v_alpha = 0.26 * a_props.z * form * u_fade * bandGain * nurseryFade;
}
`;

/**
 * Bipolar relativistic AGN jets, billowing synchrotron radio lobes, and
 * terminal bow-shock hotspots aligned along the active galaxy's polar ±Y axis.
 * Waxing strongly during Cosmic Noon (~1.5–4.5 Gyr) in X-Ray / Radio mode.
 */
export const GALAXY_JET_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec4 a_jetPos;   // sideSign (±1), axialDist (0..1), radialNorm (0..1), azimuth (0..2π)
layout(location = 1) in vec4 a_jetProps; // kind (0=spine, 1=lobe, 2=hotspot), sizeScale, brightness, seed

uniform mat4 u_viewProj;
uniform mat4 u_model;
uniform vec3 u_camPos;
uniform float u_dpr;
uniform float u_u;
uniform float u_tGyr;
uniform float u_zoom;
uniform float u_nurseryZoom;
uniform vec4 u_band;
uniform float u_aspectHeight;
uniform float u_agnStrength;

out vec3 v_color;
out float v_alpha;

void main() {
  float bandVis = u_band.z;
  float zoomVis = smoothstep(0.12, 0.52, u_zoom);
  float nurseryFade = 1.0 - smoothstep(0.16, 0.72, u_nurseryZoom);
  if (bandVis < 0.004 || zoomVis < 0.004 || nurseryFade < 0.004 || u_u < 0.04) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  float sideSign = a_jetPos.x < 0.0 ? -1.0 : 1.0;
  float axialDist = clamp(a_jetPos.y, 0.0, 1.0);
  float radialNorm = clamp(a_jetPos.z, 0.0, 1.0);
  float az = a_jetPos.w;

  float kind = a_jetProps.x;
  float sizeScale = a_jetProps.y;
  float bright = a_jetProps.z;
  float seed = a_jetProps.w;

  // Cosmic Noon AGN jet envelope (~1.5–4.5 Gyr) tapering to faint relic lobes at 13.8 Gyr
  float dNoonJet = (u_tGyr - 2.8) / 1.45;
  float noonJet = exp(-dNoonJet * dNoonJet);
  float turnOn = smoothstep(0.65, 1.75, u_tGyr);
  float agnAct = turnOn * (0.055 + 0.945 * noonJet) * (0.35 + 0.95 * u_agnStrength);

  if (agnAct < 0.01) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  float maxH = 0.55 + 1.25 * agnAct;
  float y = sideSign * (0.04 + axialDist * maxH);
  float rad = 0.02;
  float ang = az;

  vec3 col = vec3(0.0);
  float alpha = 0.0;
  float ptSize = 1.0;

  if (kind < 0.5) {
    // Tightly collimated relativistic cyan-white X-ray / electric-blue synchrotron spine
    rad = (0.010 + 0.046 * axialDist * axialDist) * (0.20 + 0.80 * radialNorm);
    ang = az + axialDist * 9.5 - u_tGyr * 1.45;
    float knot = pow(max(1e-4, 0.5 + 0.5 * sin(axialDist * 22.0 - u_tGyr * 4.2 + seed * 3.14159)), 3.0);
    vec3 xrSpine = mix(vec3(0.28, 0.72, 1.52), vec3(1.18, 1.48, 2.02), clamp(0.32 + knot * 0.72 - axialDist * 0.22, 0.0, 1.0));
    col = xrSpine;
    alpha = (0.08 + 0.14 * knot) * (1.0 - 0.32 * axialDist) * bright * agnAct;
    ptSize = (1.35 + 1.05 * knot) * sizeScale;
  } else if (kind < 1.5) {
    // Billowing violet-magenta-orange synchrotron radio lobes (axialDist in [0.42, 0.98])
    float lobeT = clamp((axialDist - 0.36) / 0.64, 0.0, 1.0);
    float lobeEnv = sin(lobeT * 3.14159265) * (0.62 + 0.48 * lobeT);
    rad = (0.055 + 0.34 * lobeEnv) * (0.30 + 0.70 * radialNorm);
    ang = az + sin(axialDist * 7.0 + seed * 6.28318) * 0.45 + u_tGyr * 0.08 * sideSign;
    vec3 xrLobe = mix(vec3(0.68, 0.22, 1.32), vec3(1.24, 0.40, 0.62), clamp(lobeT * 0.55 + seed * 0.45, 0.0, 1.0));
    xrLobe = mix(xrLobe, vec3(1.15, 0.58, 0.26), smoothstep(0.55, 0.95, radialNorm) * 0.28);
    col = xrLobe;
    alpha = (0.048 + 0.042 * (1.0 - radialNorm)) * sin(max(0.0, lobeT) * 3.14159265) * bright * agnAct;
    ptSize = (2.2 + 1.6 * lobeEnv) * sizeScale;
  } else {
    // Bright terminal bow-shock hotspots (axialDist in [0.88, 1.0])
    float tipT = clamp((axialDist - 0.88) / 0.12, 0.0, 1.0);
    rad = (0.032 + 0.13 * radialNorm) * (1.12 - 0.42 * tipT);
    ang = az;
    col = mix(vec3(1.05, 0.62, 1.85), vec3(1.48, 1.72, 2.15), clamp(1.0 - radialNorm * 0.75, 0.0, 1.0));
    alpha = (0.14 + 0.12 * (1.0 - radialNorm)) * bright * agnAct;
    ptSize = (2.6 + 1.4 * (1.0 - radialNorm)) * sizeScale;
  }

  vec3 localPos = vec3(cos(ang) * rad, y, sin(ang) * rad);
  vec4 worldPos = u_model * vec4(localPos, 1.0);
  gl_Position = u_viewProj * worldPos;

  float dist = max(0.04, length(worldPos.xyz - u_camPos));
  float px = ptSize * (u_aspectHeight * 0.0046) / max(0.24, dist);
  gl_PointSize = clamp(px * u_dpr, 1.2 * u_dpr, 12.0 * u_dpr);

  v_color = col;
  v_alpha = alpha * bandVis * zoomVis * nurseryFade;
}
`;

/**
 * Extended triaxial NFW dark matter host halo + 16 orbiting sub-halo potential wells.
 * Illuminated exclusively in Dark Matter mode (u_band.w).
 */
export const GALAXY_DM_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec4 a_dmPos;   // r, theta, phi, subhaloId (0=host, 1..16=sub-halos)
layout(location = 1) in vec4 a_dmProps; // sizeScale, brightness, potentialDepth (0..1), seed

uniform mat4 u_viewProj;
uniform mat4 u_model;
uniform vec3 u_camPos;
uniform float u_dpr;
uniform float u_u;
uniform float u_tGyr;
uniform float u_zoom;
uniform float u_nurseryZoom;
uniform vec4 u_band;
uniform float u_aspectHeight;

out vec3 v_color;
out float v_alpha;

void main() {
  float wDM = u_band.w;
  float zoomVis = smoothstep(0.12, 0.56, u_zoom);
  float nurseryFade = 1.0 - smoothstep(0.18, 0.78, u_nurseryZoom);
  float form = smoothstep(0.015, 0.08, u_u);

  if (wDM < 0.004 || zoomVis < 0.004 || nurseryFade < 0.004 || form < 0.004) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  float r = a_dmPos.x;
  float theta = a_dmPos.y;
  float phi = a_dmPos.z;
  float subId = a_dmPos.w;

  float sizeScale = a_dmProps.x;
  float bright = a_dmProps.y;
  float pot = clamp(a_dmProps.z, 0.0, 1.0);
  float seed = a_dmProps.w;

  // Spherical -> Cartesian (already clustered around host or 16 distinct sub-halo centers)
  float sp = sin(phi);
  vec3 p = vec3(r * sp * cos(theta), r * cos(phi), r * sp * sin(theta));

  float isSub = step(0.5, subId);
  if (isSub < 0.5) {
    // Gentle triaxial stretch for the extended NFW host halo potential well
    p *= vec3(1.12, 0.84, 0.96);
  } else {
    // Clean rigid orbital rotation around Y so each of the 16 sub-halo wells stays intact
    float orbAng = u_tGyr * (0.04 + 0.012 * mod(subId, 5.0));
    float co = cos(orbAng);
    float so = sin(orbAng);
    p = vec3(p.x * co - p.z * so, p.y, p.x * so + p.z * co);
  }

  vec4 worldPos = u_model * vec4(p, 1.0);
  gl_Position = u_viewProj * worldPos;

  float dist = max(0.04, length(worldPos.xyz - u_camPos));

  // Royal indigo outer halo -> vivid violet mid-halo -> luminous cyan-white potential-well cores
  vec3 dmDeep = vec3(0.10, 0.08, 0.44);
  vec3 dmMid  = vec3(0.42, 0.24, 0.98);
  vec3 dmCore = vec3(0.68, 0.96, 1.54);
  vec3 col = mix(dmDeep, dmMid, smoothstep(0.05, 0.55, pot));
  col = mix(col, dmCore, smoothstep(0.48, 0.96, pot));
  // Subtle icy boost on orbiting sub-halo potential wells
  col = mix(col, vec3(0.62, 0.88, 1.52), isSub * (0.28 + 0.42 * pot));

  float alpha = (0.042 + 0.095 * pot + 0.055 * isSub) * bright * (0.78 + 0.22 * seed);
  alpha *= wDM * zoomVis * nurseryFade * form;

  float px = sizeScale * (1.45 + 1.15 * pot + 0.45 * isSub) * (u_aspectHeight * 0.0042) / max(0.28, dist);
  gl_PointSize = clamp(px * u_dpr, 1.1 * u_dpr, 9.5 * u_dpr);

  v_color = col;
  v_alpha = alpha;
}
`;

/**
 * Shared GLSL helpers for stateless GPU star-nursery & protoplanetary disk evolution.
 */
const NURSERY_COMMON_GLSL = `
const float NURSERY_GAP_0 = 0.235;
const float NURSERY_GAP_1 = 0.315;
const float NURSERY_GAP_2 = 0.465;
const float NURSERY_GAP_3 = 0.640;
const float NURSERY_GAP_4 = 0.835;

vec3 evalGapSingle(float r, float g) {
  float d = r - g;
  float w = 0.026 + 0.022 * g;
  float ad = abs(d);
  float gm = 1.0 - smoothstep(w * 0.42, w * 1.18, ad);
  float edge = ad - w * 1.34;
  float rg = exp(-(edge * edge) / (w * w * 0.28));
  float sgn = d >= 0.0 ? 1.0 : -1.0;
  float sh = sgn * exp(-(ad * ad) / (w * w * 1.45)) * (w * 0.56);
  return vec3(gm, rg, sh);
}

// Returns vec3(gapMask, pressureRidgeBoost, radialShift)
vec3 evalGapField(float r) {
  vec3 g0 = evalGapSingle(r, NURSERY_GAP_0);
  vec3 g1 = evalGapSingle(r, NURSERY_GAP_1);
  vec3 g2 = evalGapSingle(r, NURSERY_GAP_2);
  vec3 g3 = evalGapSingle(r, NURSERY_GAP_3);
  vec3 g4 = evalGapSingle(r, NURSERY_GAP_4);
  float mask = max(max(max(g0.x, g1.x), max(g2.x, g3.x)), g4.x);
  float ridge = max(max(max(g0.y, g1.y), max(g2.y, g3.y)), g4.y);
  float shift = g0.z + g1.z + g2.z + g3.z + g4.z;
  return vec3(mask, ridge, shift);
}

// Radial blackbody color gradient for the protoplanetary accretion disk
vec3 evalDiskBlackbody(float r) {
  vec3 innerRim = vec3(1.48, 1.24, 0.84);
  vec3 midAmber = vec3(1.22, 0.56, 0.19);
  vec3 outerRose = vec3(0.46, 0.27, 0.44);
  vec3 c = mix(innerRim, midAmber, smoothstep(0.06, 0.36, r));
  c = mix(c, outerRose, smoothstep(0.42, 0.96, r));
  return c;
}
`;

/**
 * Star Nursery & Protoplanetary Disk 42,000-particle shader.
 * role 0: collapsing cloud core -> flared Keplerian disk -> gap-carved rings -> debris belts
 * role 1: ultra-fine concentric orbital trace rings
 * role 2: bipolar Herbig-Haro jets along +Y / -Y poles
 * role 3: outer pc-scale H II nebula specks & sibling cluster stars
 */
export const NURSERY_PARTICLE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec4 a_nOrbit; // rNorm, theta0, zNorm, role
layout(location = 1) in vec4 a_nCloud; // cloudX, cloudY, cloudZ, streamPhase
layout(location = 2) in vec4 a_nProps; // sizeScale, brightness, seed, aux

uniform mat4 u_viewProj;
uniform mat4 u_viewRel;
uniform mat4 u_model;
uniform float u_dpr;
uniform float u_u;
uniform float u_tGyr;
uniform float u_timeSec;
uniform float u_zoom;
uniform float u_nurseryZoom;
uniform float u_aspectHeight;
uniform float u_tCollapse;
uniform float u_tIgnite;
uniform float u_tGaps;
uniform float u_tMature;
uniform float u_isActiveNursery;
uniform vec4 u_band;

out vec3 v_color;
out float v_alpha;

${NURSERY_COMMON_GLSL}

void main() {
  float wOpt = u_band.x;
  float wIR  = u_band.y;
  float wXR  = u_band.z;
  float wDM  = u_band.w;

  float r0 = a_nOrbit.x;
  float theta0 = a_nOrbit.y;
  float zNorm = a_nOrbit.z;
  float role = a_nOrbit.w;

  float streamPhase = a_nCloud.w;
  float sizeScale = a_nProps.x;
  float bright = a_nProps.y;
  float seed = a_nProps.z;
  float aux = a_nProps.w;

  // Fade out for Big Bang / CMB domination (relaxed in Dark Matter so stream shows for u > 0.03)
  float earlyFadeOpt = smoothstep(0.06, 0.14, u_u);
  float earlyFadeDM = smoothstep(0.025, 0.055, u_u);
  float earlyFade = mix(earlyFadeOpt, earlyFadeDM, wDM);
  float zoomVis = smoothstep(0.24, 0.52, u_zoom);
  if (earlyFade < 0.005 || zoomVis < 0.005) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  float modelScale = max(1e-6, length(u_model[0].xyz));
  float enrichEnv = smoothstep(1.5, 3.6, u_tGyr);
  float collapseProg = smoothstep(u_tCollapse - 0.55, u_tIgnite + 0.06, u_tGyr);
  float jetEnvOpt = smoothstep(u_tIgnite - 0.14, u_tIgnite + 0.03, u_tGyr)
                  * (1.0 - smoothstep(u_tIgnite + 0.09, u_tGaps - 0.02, u_tGyr));
  float jetEnvWide = smoothstep(u_tCollapse + 0.08, u_tIgnite, u_tGyr)
                   * (1.0 - smoothstep(u_tIgnite + 0.22, u_tGaps + 0.28, u_tGyr));
  float jetWiden = step(0.01, wIR + wXR) * clamp(wIR + wXR, 0.0, 1.0);
  float jetEnv = mix(jetEnvOpt, max(jetEnvOpt, jetEnvWide), jetWiden);
  float gapProg = smoothstep(u_tIgnite + 0.12, u_tGaps, u_tGyr);
  float matureProg = smoothstep(u_tGaps + 0.12, u_tMature + 0.35, u_tGyr);
  float diskRemain = 1.0 - 0.985 * matureProg;
  float preCoreEnv = smoothstep(u_tCollapse - 0.45, u_tCollapse + 0.15, u_tGyr)
                   * (1.0 - smoothstep(u_tIgnite - 0.04, u_tIgnite + 0.18, u_tGyr));
  float innerVis = smoothstep(0.02, 0.24, u_nurseryZoom);

  vec3 localPos = vec3(0.0);
  vec3 col = vec3(0.0);
  float alpha = 0.0;
  float worldR = 0.000018;
  float minPx = 0.95 * u_dpr;
  float maxPx = 4.6 * u_dpr;

  if (role < 0.5) {
    // Role 0: Collapsing cloud core -> flared Keplerian disk -> gap-carved rings -> debris belts
    if (u_isActiveNursery < 0.5 || innerVis < 0.005) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      v_color = vec3(0.0);
      v_alpha = 0.0;
      return;
    }

    vec3 gapPre = evalGapField(r0);
    float rDisk = max(0.02, r0 + gapPre.z * gapProg);
    float thetaDisk = theta0 + (0.45 / pow(max(0.04, rDisk), 1.35)) * ((u_tGyr - 8.5) * 4.5 + u_timeSec * 0.045);
    float flareH = 0.035 + 0.11 * pow(max(rDisk, 1e-4), 1.25);
    vec3 diskPos = vec3(cos(thetaDisk) * rDisk, zNorm * flareH, sin(thetaDisk) * rDisk);

    // Curved angular-momentum-conserving streamline from cloud envelope to disk plane
    float localCollapse = clamp(smoothstep(u_tCollapse - 0.55, u_tIgnite + 0.06, u_tGyr + (0.5 - r0) * 0.16), 0.0, 1.0);
    float smoothC = localCollapse * localCollapse * (3.0 - 2.0 * localCollapse);
    float swirlAng = (1.0 - smoothC) * (1.8 + streamPhase * 2.4) * smoothstep(u_tCollapse - 0.75, u_tCollapse + 0.15, u_tGyr);
    float cSw = cos(swirlAng);
    float sSw = sin(swirlAng);
    vec3 cloudP = a_nCloud.xyz;
    cloudP.xz = vec2(cloudP.x * cSw - cloudP.z * sSw, cloudP.x * sSw + cloudP.z * cSw);
    float turb = 1.0 - smoothC;
    cloudP += vec3(
      sin(u_timeSec * 0.22 + streamPhase * 6.2831 + a_nCloud.y * 2.5),
      cos(u_timeSec * 0.18 + streamPhase * 4.7124 + a_nCloud.x * 2.1),
      sin(u_timeSec * 0.20 + streamPhase * 5.3 + a_nCloud.z * 2.3)
    ) * 0.055 * turb;

    localPos = mix(cloudP, diskPos, smoothC);

    // Gap attenuation & pressure-bump brightening
    vec3 gapPost = evalGapField(rDisk);
    float gapAtten = mix(1.0, 0.03, gapPost.x * gapProg);
    float ridgeBoost = 1.0 + 0.85 * gapPost.y * gapProg * (1.0 - matureProg * 0.78);

    // Mature debris belts (Asteroid belt + outer Kuiper ring)
    float astMask = smoothstep(0.325, 0.352, r0) * (1.0 - smoothstep(0.398, 0.425, r0));
    float kuiMask = smoothstep(0.855, 0.885, r0) * (1.0 - smoothstep(1.06, 1.13, r0));
    float debrisKeep = max(astMask * 0.62, kuiMask * 0.72);
    float debrisMask = max(astMask, kuiMask);

    // Optical colors across epochs (exact main)
    vec3 primCol = vec3(0.24, 0.34, 0.86);
    vec3 cloudCol = mix(vec3(0.76, 0.28, 0.44), vec3(0.24, 0.56, 0.76), seed);
    vec3 coreCol = mix(vec3(1.22, 0.46, 0.15), vec3(0.54, 0.24, 0.30), clamp(r0 * 1.1, 0.0, 1.0));
    vec3 diskCol = evalDiskBlackbody(rDisk) * mix(1.0, 1.24, gapPost.y * gapProg);
    vec3 astCol = vec3(0.72, 0.62, 0.50);
    vec3 kuiCol = vec3(0.50, 0.72, 0.98);
    vec3 debrisCol = mix(astCol, kuiCol, smoothstep(0.55, 0.85, r0));

    vec3 colOpt = mix(primCol, cloudCol, enrichEnv);
    colOpt = mix(colOpt, coreCol, preCoreEnv * 0.82);
    colOpt = mix(colOpt, diskCol, smoothstep(0.22, 0.86, collapseProg));
    colOpt = mix(colOpt, debrisCol, matureProg * debrisMask);

    float innerHole = mix(1.0, smoothstep(0.035, 0.105, rDisk), smoothstep(u_tIgnite - 0.12, u_tIgnite + 0.12, u_tGyr));
    float baseA = mix(0.018, 0.021, smoothstep(0.08, 0.92, collapseProg)) * (0.65 + 0.65 * bright);
    float enrichA = baseA * mix(0.55, 1.0, enrichEnv + preCoreEnv * 0.55);
    float evolA = mix(diskRemain * gapAtten * ridgeBoost, max(diskRemain * gapAtten, debrisKeep), matureProg);
    float alphaOpt = enrichA * evolA * innerHole * innerVis * earlyFade * zoomVis;

    // Infrared: warm JWST/ALMA golden-amber-crimson dust emission & warm debris belts
    vec3 irCloud = mix(vec3(1.12, 0.34, 0.10), vec3(1.42, 0.68, 0.22), seed);
    vec3 irCore = mix(vec3(1.48, 0.56, 0.16), vec3(0.98, 0.28, 0.10), clamp(r0 * 1.1, 0.0, 1.0));
    vec3 irDisk = mix(vec3(1.52, 0.98, 0.44), vec3(1.28, 0.46, 0.14), smoothstep(0.10, 0.62, rDisk));
    irDisk = mix(irDisk, vec3(0.95, 0.26, 0.12), smoothstep(0.62, 1.05, rDisk));
    irDisk *= mix(1.0, 1.32, gapPost.y * gapProg);
    vec3 irDebris = mix(vec3(1.42, 0.66, 0.20), vec3(1.20, 0.44, 0.16), smoothstep(0.55, 0.85, r0));
    vec3 colIR = mix(irCloud, irCore, preCoreEnv * 0.85);
    colIR = mix(colIR, irDisk, smoothstep(0.22, 0.86, collapseProg));
    colIR = mix(colIR, irDebris, matureProg * debrisMask);
    float irGain = mix(1.55, 1.80, matureProg * debrisMask);
    float alphaIR = alphaOpt * irGain;

    // X-Ray / Radio: ALMA sub-mm/cm pebble-ring emission (cyan-teal outer -> warm amber inner rim)
    float ridgeTrap = gapPost.y * gapProg * (1.0 - matureProg * 0.65);
    vec3 xrCloud = mix(vec3(0.16, 0.58, 0.92), vec3(0.42, 0.34, 0.96), seed);
    vec3 xrDisk = mix(vec3(1.38, 0.82, 0.32), vec3(0.22, 0.86, 1.18), smoothstep(0.14, 0.72, rDisk));
    xrDisk = mix(xrDisk, vec3(0.18, 0.58, 0.98), smoothstep(0.72, 1.08, rDisk));
    xrDisk *= (0.88 + 0.95 * ridgeTrap);
    vec3 xrDebris = mix(vec3(1.06, 0.70, 0.34), vec3(0.28, 0.80, 1.16), smoothstep(0.55, 0.85, r0));
    vec3 colXR = mix(xrCloud, xrDisk, smoothstep(0.22, 0.86, collapseProg));
    colXR = mix(colXR, xrDebris, matureProg * debrisMask);
    float xrEvolA = mix(diskRemain * gapAtten * (1.0 + 1.45 * ridgeTrap), max(diskRemain * gapAtten, debrisKeep * 0.72), matureProg);
    float alphaXR = enrichA * xrEvolA * innerHole * innerVis * earlyFade * zoomVis;

    // Dark Matter: ~3,800 particles (seed < 0.16) morph into collisionless 3D phase-space stream
    bool isDmStream = seed < 0.16;
    if (isDmStream && wDM > 0.001) {
      float streamDrift = u_timeSec * 0.08 + u_tGyr * 0.16 + streamPhase * 6.2831;
      vec3 driftRaw = vec3(-a_nCloud.z, 0.28 * sin(streamPhase * 6.2831), a_nCloud.x);
      float dLen = length(driftRaw);
      vec3 driftDir = dLen > 1e-5 ? (driftRaw / dLen) : vec3(1.0, 0.0, 0.0);
      vec3 dmStreamPos = a_nCloud.xyz * 0.95 + driftDir * (sin(streamDrift) * 0.18);
      localPos = mix(localPos, dmStreamPos, wDM);
    }
    vec3 colDM = isDmStream
      ? mix(vec3(0.20, 0.14, 0.68), vec3(0.56, 0.84, 1.48), clamp(0.3 + 0.7 * (1.0 - r0 * 0.65 + 0.35 * sin(streamPhase * 12.56)), 0.0, 1.0))
      : vec3(0.26, 0.30, 0.72);
    float dmStreamAlpha = (0.048 + 0.052 * bright) * innerVis * earlyFade * zoomVis;
    float alphaDM = isDmStream ? dmStreamAlpha : alphaOpt * 0.035;

    col = colOpt * wOpt + colIR * wIR + colXR * wXR + colDM * wDM;
    alpha = alphaOpt * wOpt + alphaIR * wIR + alphaXR * wXR + alphaDM * wDM;

    worldR = modelScale * mix(0.011, 0.0052, smoothC) * (0.55 + 0.65 * sizeScale);
    maxPx = mix(5.8, 3.6, smoothC) * u_dpr;
    if (isDmStream && wDM > 0.001) {
      worldR = mix(worldR, modelScale * 0.012 * (0.65 + 0.75 * sizeScale), wDM);
      maxPx = mix(maxPx, 6.2 * u_dpr, wDM);
    }
  } else if (role < 1.5) {
    // Role 1: Ultra-fine concentric orbital trace rings
    float ringEnv = smoothstep(u_tGaps - 0.05, u_tMature, u_tGyr) * smoothstep(0.05, 0.28, u_nurseryZoom);
    if (u_isActiveNursery < 0.5 || ringEnv < 0.005) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      v_color = vec3(0.0);
      v_alpha = 0.0;
      return;
    }

    localPos = vec3(cos(theta0) * r0, 0.0, sin(theta0) * r0);
    vec3 colOpt = mix(vec3(0.76, 0.72, 0.64), vec3(0.56, 0.74, 0.96), smoothstep(0.22, 0.86, r0));
    vec3 colIR  = mix(vec3(1.22, 0.72, 0.28), vec3(0.98, 0.48, 0.18), smoothstep(0.22, 0.86, r0));
    vec3 colXR  = mix(vec3(0.32, 0.82, 1.18), vec3(0.24, 0.62, 1.05), smoothstep(0.22, 0.86, r0));
    vec3 colDM  = vec3(0.34, 0.36, 0.88);
    float alphaBase = 0.088 * (0.65 + 0.35 * bright) * ringEnv * earlyFade * zoomVis;
    col = colOpt * wOpt + colIR * wIR + colXR * wXR + colDM * wDM;
    alpha = alphaBase * (wOpt * 1.0 + wIR * 0.95 + wXR * 0.72 + wDM * 0.08);
    worldR = modelScale * 0.0018;
    minPx = 1.0 * u_dpr;
    maxPx = 1.9 * u_dpr;
  } else if (role < 2.5) {
    // Role 2: Bipolar Herbig-Haro jets along +Y and -Y poles
    if (u_isActiveNursery < 0.5 || jetEnv < 0.005 || innerVis < 0.005 || wDM > 0.996) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      v_color = vec3(0.0);
      v_alpha = 0.0;
      return;
    }

    float poleSign = zNorm >= 0.0 ? 1.0 : -1.0;
    float axial = clamp(r0, 0.04, 1.35);
    float coneR = (0.005 + pow(max(axial, 1e-4), 1.06) * 0.044) * (0.20 + 0.80 * seed);
    float jetAng = theta0 + axial * 2.2 - u_timeSec * 0.65 * poleSign;
    localPos = vec3(cos(jetAng) * coneR, poleSign * axial, sin(jetAng) * coneR);

    float knotWave = 0.5 + 0.5 * sin(axial * 14.0 - u_timeSec * 1.9 + aux * 6.2831);
    float knot = 0.42 + 0.58 * knotWave * knotWave;
    float isSpine = 1.0 - smoothstep(0.28, 0.68, seed);
    vec3 spineCol = vec3(0.28, 0.82, 1.28);
    vec3 shockCol = vec3(1.08, 0.28, 0.56);
    vec3 colOpt = mix(shockCol, spineCol, isSpine * (0.76 + 0.24 * (1.0 - knotWave)));
    vec3 colIR  = mix(vec3(1.22, 0.36, 0.14), vec3(1.48, 0.84, 0.30), isSpine * (0.65 + 0.35 * knotWave));
    vec3 colXR  = mix(vec3(1.18, 0.28, 0.96), vec3(0.76, 1.56, 2.05), clamp(isSpine * 0.65 + knotWave * knotWave * 0.55, 0.0, 1.0));

    float axialFade = smoothstep(0.04, 0.16, axial) * (1.0 - smoothstep(0.55, 1.28, axial));
    float alphaOpt = 0.022 * (0.5 + 0.5 * bright) * knot * axialFade * jetEnv * innerVis * earlyFade * zoomVis;
    col = colOpt * wOpt + colIR * wIR + colXR * wXR;
    alpha = alphaOpt * (wOpt * 1.0 + wIR * 1.35 + wXR * 2.25);
    worldR = modelScale * (0.018 + 0.012 * sizeScale) * (0.8 + 0.7 * axial);
    minPx = 1.8 * u_dpr;
    maxPx = 11.5 * u_dpr;
  } else {
    // Role 3: Outer pc-scale H II nebula specks & sibling cluster stars
    float outerFade = mix(0.65, 0.48, smoothstep(0.45, 0.98, u_nurseryZoom));
    localPos = vec3(cos(theta0) * r0, zNorm, sin(theta0) * r0);

    bool isStar = seed > 0.72;
    if (isStar) {
      vec3 primStar = vec3(0.42, 0.58, 1.15);
      vec3 sibStar = mix(vec3(0.72, 0.86, 1.32), vec3(1.18, 0.98, 0.76), clamp(aux, 0.0, 1.0));
      vec3 colOpt = mix(primStar, sibStar, enrichEnv);
      float alphaOpt = (0.04 + 0.14 * enrichEnv) * (0.55 + 0.65 * bright) * outerFade * earlyFade * zoomVis;

      // IR boosts embedded newborn sibling protostars (2.6× warm golden-white)
      vec3 colIR = vec3(1.52, 1.08, 0.58);
      float alphaIR = (0.04 + 0.14 * max(enrichEnv, 0.45)) * (0.55 + 0.65 * bright) * outerFade * earlyFade * zoomVis * 2.6;

      // X-Ray glints ~20% of young stars with magnetic coronal flares (2.5× cyan-white)
      float isFlare = step(0.80, fract(seed * 91.73 + aux * 37.19));
      vec3 colXR = mix(vec3(0.32, 0.58, 1.05), vec3(0.82, 1.52, 2.05), isFlare);
      float alphaXR = alphaOpt * mix(0.22, 2.50, isFlare);

      // DM outer pc-scale collisionless dark-matter halo stream
      vec3 colDM = mix(vec3(0.22, 0.16, 0.72), vec3(0.46, 0.62, 1.24), clamp(aux, 0.0, 1.0));
      float alphaDM = 0.18 * (0.55 + 0.65 * bright) * outerFade * earlyFade * zoomVis * 0.045;

      col = colOpt * wOpt + colIR * wIR + colXR * wXR + colDM * wDM;
      alpha = alphaOpt * wOpt + alphaIR * wIR + alphaXR * wXR + alphaDM * wDM;
      worldR = modelScale * 0.018 * (0.6 + 0.6 * sizeScale);
      minPx = 0.95 * u_dpr;
      maxPx = 3.8 * u_dpr;
    } else {
      vec3 primNeb = vec3(0.20, 0.30, 0.78);
      vec3 haCol = vec3(1.15, 0.22, 0.48);
      vec3 o3Col = vec3(0.14, 0.76, 0.94);
      vec3 colOpt = mix(primNeb, mix(haCol, o3Col, smoothstep(0.32, 0.72, aux)), enrichEnv);
      float alphaOpt = (0.010 + 0.032 * enrichEnv) * (0.6 + 0.5 * bright) * outerFade * earlyFade * zoomVis;

      vec3 colIR = mix(vec3(1.28, 0.44, 0.14), vec3(1.48, 0.78, 0.26), smoothstep(0.32, 0.72, aux));
      float alphaIR = alphaOpt * 1.45;

      vec3 colXR = mix(vec3(0.42, 0.28, 1.12), vec3(0.22, 0.92, 1.38), smoothstep(0.32, 0.72, aux));
      float alphaXR = alphaOpt * 0.85;

      vec3 colDM = mix(vec3(0.18, 0.12, 0.62), vec3(0.38, 0.52, 1.15), clamp(aux, 0.0, 1.0));
      float alphaDM = 0.042 * (0.6 + 0.5 * bright) * outerFade * earlyFade * zoomVis * 0.045;

      col = colOpt * wOpt + colIR * wIR + colXR * wXR + colDM * wDM;
      alpha = alphaOpt * wOpt + alphaIR * wIR + alphaXR * wXR + alphaDM * wDM;
      worldR = modelScale * 0.055 * (0.7 + 0.7 * sizeScale);
      minPx = 1.2 * u_dpr;
      maxPx = 7.5 * u_dpr;
    }
    alpha *= mix(0.42, 1.0, u_isActiveNursery);
  }

  vec4 camRelPos = u_model * vec4(localPos, 1.0);
  vec4 clip = u_viewProj * camRelPos;
  gl_Position = clip;

  if (alpha < 0.002 || clip.w <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  float dist = max(1e-4, length(camRelPos.xyz));
  float px = (worldR * u_aspectHeight * 2.15) / dist;
  gl_PointSize = clamp(px, minPx, maxPx);

  v_color = col;
  v_alpha = alpha;
}
`;

/**
 * Star Nursery Volumetric Dust & Gas Splat Shader.
 * u_mode = 0.0 (DUST_SPLAT_FS): kind 0 dark Bok-globule pillars & disk midplane dust lane
 * u_mode = 1.0 (SOFT_SPLAT_FS): kind 1 outer H II clouds, kind 2 warm core/disk haze, kind 3 star corona
 */
export const NURSERY_SPLAT_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec4 a_sPos;   // rNorm, theta0, zNorm, kind
layout(location = 1) in vec4 a_sCloud; // cloudX, cloudY, cloudZ, phase
layout(location = 2) in vec4 a_sProps; // sizeScale, opacity, seed, aux

uniform mat4 u_viewProj;
uniform mat4 u_viewRel;
uniform mat4 u_model;
uniform float u_dpr;
uniform float u_u;
uniform float u_tGyr;
uniform float u_timeSec;
uniform float u_zoom;
uniform float u_nurseryZoom;
uniform float u_aspectHeight;
uniform float u_tCollapse;
uniform float u_tIgnite;
uniform float u_tGaps;
uniform float u_tMature;
uniform float u_isActiveNursery;
uniform float u_mode; // 0 = absorptive dust, 1 = emissive gas/glow
uniform vec4 u_band;

out vec3 v_color;
out float v_alpha;

${NURSERY_COMMON_GLSL}

void main() {
  float wOpt = u_band.x;
  float wIR  = u_band.y;
  float wXR  = u_band.z;
  float wDM  = u_band.w;

  float r0 = a_sPos.x;
  float theta0 = a_sPos.y;
  float zNorm = a_sPos.z;
  float kind = a_sPos.w;

  bool isDust = kind < 0.5;
  bool dustGlow = (wIR + wXR * 0.35) > 0.01 && u_isActiveNursery > 0.5;
  if ((u_mode < 0.5 && !isDust) || (u_mode > 0.5 && isDust && !dustGlow)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  // For non-active nursery reticles, draw only outer emissive H II clouds (kind 1)
  if (u_isActiveNursery < 0.5 && (kind < 0.5 || kind > 1.5)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  float earlyFade = smoothstep(0.06, 0.14, u_u);
  float zoomVis = smoothstep(0.24, 0.54, u_zoom);
  if (earlyFade < 0.005 || zoomVis < 0.005) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  float sizeScale = a_sProps.x;
  float baseOp = a_sProps.y;
  float seed = a_sProps.z;
  float aux = a_sProps.w;
  float phase = a_sCloud.w;

  float modelScale = max(1e-6, length(u_model[0].xyz));
  float enrichEnv = smoothstep(1.5, 3.6, u_tGyr);
  float collapseProg = smoothstep(u_tCollapse - 0.55, u_tIgnite + 0.06, u_tGyr);
  float preCoreEnv = smoothstep(u_tCollapse - 0.50, u_tCollapse + 0.12, u_tGyr)
                   * (1.0 - smoothstep(u_tIgnite - 0.02, u_tIgnite + 0.22, u_tGyr));
  float igniteEnv = smoothstep(u_tIgnite - 0.16, u_tIgnite + 0.06, u_tGyr);
  float gapProg = smoothstep(u_tIgnite + 0.12, u_tGaps, u_tGyr);
  float matureProg = smoothstep(u_tGaps + 0.12, u_tMature + 0.35, u_tGyr);
  float diskRemain = 1.0 - 0.985 * matureProg;
  float innerVis = smoothstep(0.02, 0.24, u_nurseryZoom);

  vec3 localPos = vec3(0.0);
  vec3 col = vec3(0.0);
  float alpha = 0.0;
  float localRad = 0.12;
  float minPx = 3.0 * u_dpr;
  float maxPx = 150.0 * u_dpr;

  if (kind < 0.5) {
    // Kind 0: Dark Bok-globule pillars (aux < 0.5) & disk midplane dust lane (aux >= 0.5)
    float dustExtScale = max(0.0, 1.0 - wIR * 0.96 - wXR * 0.94 - wDM * 0.98);
    if (aux < 0.5) {
      float pillarDrift = 0.04 * sin(u_timeSec * 0.14 + phase * 6.2831);
      float pull = mix(1.0, 0.78, collapseProg * 0.5);
      localPos = a_sCloud.xyz * pull + vec3(pillarDrift, 0.0, -pillarDrift * 0.7);
      if (u_mode < 0.5) {
        col = vec3(0.014, 0.008, 0.006);
        float pillarFade = mix(0.95, 0.36, matureProg) * mix(1.0, 0.32, smoothstep(0.55, 1.0, u_nurseryZoom));
        alpha = baseOp * 0.62 * enrichEnv * pillarFade * dustExtScale * earlyFade * zoomVis;
      } else {
        // Translucent golden-coral JWST MIRI PAH thermal filaments + faint XR scatter
        vec3 glowCol = mix(vec3(1.18, 0.38, 0.14), vec3(1.42, 0.72, 0.24), seed) * wIR
                     + vec3(0.18, 0.68, 0.95) * (wXR * 0.35);
        col = glowCol / max(1e-4, wIR + wXR * 0.35);
        alpha = baseOp * enrichEnv * (0.024 * wIR + 0.010 * wXR) * earlyFade * zoomVis;
      }
      localRad = (0.34 + 0.26 * seed) * sizeScale;
      maxPx = 165.0 * u_dpr;
    } else {
      vec3 gapPre = evalGapField(r0);
      float rDisk = max(0.04, r0 + gapPre.z * gapProg);
      float thetaDisk = theta0 + (0.45 / pow(max(0.04, rDisk), 1.35)) * ((u_tGyr - 8.5) * 4.5 + u_timeSec * 0.045);
      float flareH = 0.025 + 0.08 * pow(max(rDisk, 1e-4), 1.25);
      vec3 diskPos = vec3(cos(thetaDisk) * rDisk, zNorm * flareH, sin(thetaDisk) * rDisk);

      float localCollapse = clamp(smoothstep(u_tCollapse - 0.55, u_tIgnite + 0.06, u_tGyr + (0.5 - r0) * 0.14), 0.0, 1.0);
      float smoothC = localCollapse * localCollapse * (3.0 - 2.0 * localCollapse);
      localPos = mix(a_sCloud.xyz, diskPos, smoothC);

      vec3 gapPost = evalGapField(rDisk);
      float gapAtten = mix(1.0, 0.10, gapPost.x * gapProg);
      if (u_mode < 0.5) {
        col = vec3(0.018, 0.009, 0.005);
        alpha = baseOp * 0.40 * smoothC * diskRemain * gapAtten * dustExtScale * innerVis * earlyFade * zoomVis;
      } else {
        vec3 glowCol = mix(vec3(1.38, 0.54, 0.16), vec3(1.52, 0.86, 0.28), seed) * wIR
                     + vec3(0.22, 0.78, 1.12) * (wXR * 0.35);
        col = glowCol / max(1e-4, wIR + wXR * 0.35);
        alpha = baseOp * smoothC * diskRemain * gapAtten * (0.036 * wIR + 0.010 * wXR) * innerVis * earlyFade * zoomVis;
      }
      localRad = mix(0.28, 0.095 + 0.06 * rDisk, smoothC) * sizeScale;
      maxPx = 115.0 * u_dpr;
    }
  } else if (kind < 1.5) {
    // Kind 1: Emissive outer pc-scale H II rose-magenta H-alpha and cyan-teal [O III] clouds
    float galSoften = mix(0.18, 1.0, smoothstep(0.18, 0.82, u_nurseryZoom));
    float matureDim = mix(1.0, 0.52, matureProg);
    float outerFade = galSoften * matureDim;
    float slowAng = theta0 + u_timeSec * 0.004 * (seed - 0.5);
    localPos = vec3(cos(slowAng) * r0, zNorm, sin(slowAng) * r0);

    vec3 primCol = vec3(0.16, 0.26, 0.68);
    vec3 haCol = vec3(1.08, 0.19, 0.44);
    vec3 o3Col = vec3(0.12, 0.72, 0.92);
    vec3 nebCol = mix(haCol, o3Col, smoothstep(0.30, 0.72, aux));
    vec3 colOpt = mix(primCol, nebCol, enrichEnv);
    vec3 colIR  = mix(vec3(1.18, 0.42, 0.12), vec3(1.46, 0.78, 0.26), smoothstep(0.28, 0.72, aux));
    vec3 colXR  = mix(vec3(0.48, 0.24, 1.12), vec3(0.20, 0.86, 1.38), smoothstep(0.28, 0.72, aux));
    vec3 colDM  = vec3(0.24, 0.28, 0.78);
    col = colOpt * wOpt + colIR * wIR + colXR * wXR + colDM * wDM;

    float alphaOpt = baseOp * (0.004 + 0.011 * enrichEnv) * outerFade * earlyFade * zoomVis;
    float bandGain = wOpt * 1.0 + wIR * 1.35 + wXR * 0.95 + wDM * 0.03;
    alpha = alphaOpt * bandGain;
    localRad = clamp(max(0.48, r0 * 0.24) * sizeScale, 0.30, 2.8);
    maxPx = mix(52.0, 145.0, smoothstep(0.18, 0.85, u_nurseryZoom)) * u_dpr;
  } else if (kind < 2.5) {
    // Kind 2: Warm infrared/amber pre-stellar core glow & protoplanetary disk thermal haze
    vec3 gapPre = evalGapField(r0);
    float rDisk = max(0.03, r0 + gapPre.z * gapProg);
    float thetaDisk = theta0 + (0.45 / pow(max(0.04, rDisk), 1.35)) * ((u_tGyr - 8.5) * 4.5 + u_timeSec * 0.045);
    float flareH = 0.03 + 0.095 * pow(max(rDisk, 1e-4), 1.25);
    vec3 diskPos = vec3(cos(thetaDisk) * rDisk, zNorm * flareH, sin(thetaDisk) * rDisk);

    float localCollapse = clamp(smoothstep(u_tCollapse - 0.55, u_tIgnite + 0.06, u_tGyr + (0.5 - r0) * 0.16), 0.0, 1.0);
    float smoothC = localCollapse * localCollapse * (3.0 - 2.0 * localCollapse);
    localPos = mix(a_sCloud.xyz, diskPos, smoothC);

    vec3 gapPost = evalGapField(rDisk);
    float gapAtten = mix(1.0, 0.03, gapPost.x * gapProg);

    vec3 coreWarm = vec3(1.18, 0.38, 0.12);
    vec3 diskWarm = evalDiskBlackbody(rDisk) * 0.85;
    vec3 colOpt = mix(coreWarm, diskWarm, smoothstep(0.20, 0.85, smoothC));
    vec3 colIR  = mix(vec3(1.42, 0.54, 0.14), vec3(1.56, 0.90, 0.30), smoothstep(0.20, 0.85, smoothC) * (1.0 - rDisk * 0.4));
    vec3 colXR  = mix(vec3(0.24, 0.72, 1.08), vec3(0.28, 0.92, 1.22), smoothstep(0.20, 0.85, smoothC));
    vec3 colDM  = vec3(0.24, 0.28, 0.78);
    col = colOpt * wOpt + colIR * wIR + colXR * wXR + colDM * wDM;

    float preGlow = preCoreEnv * 0.028;
    float zodiOpt = 0.002 * matureProg * (1.0 - smoothstep(0.05, 0.16, rDisk));
    float zodiIR  = 0.007 * matureProg * (1.0 - smoothstep(0.06, 0.52, rDisk));
    float diskGlowOpt = smoothC * (0.018 * diskRemain * gapAtten + zodiOpt);
    float diskGlowIR  = smoothC * (0.018 * diskRemain * gapAtten + zodiIR);
    float alphaOpt = baseOp * (preGlow + diskGlowOpt) * innerVis * earlyFade * zoomVis;
    float alphaIR  = baseOp * (preGlow + diskGlowIR) * 1.75 * innerVis * earlyFade * zoomVis;
    float alphaXR  = alphaOpt * 0.75;
    float alphaDM  = alphaOpt * 0.02;
    alpha = alphaOpt * wOpt + alphaIR * wIR + alphaXR * wXR + alphaDM * wDM;
    localRad = mix(0.28, 0.10 + 0.072 * rDisk, smoothC) * sizeScale;
    maxPx = 115.0 * u_dpr;
  } else {
    // Kind 3: Central G-type protostar / main-sequence sun soft corona layers
    localPos = a_sCloud.xyz * 0.012;
    vec3 protoCol = vec3(1.22, 0.52, 0.18);
    vec3 sunCol = vec3(1.32, 1.05, 0.66);
    vec3 colOpt = mix(protoCol, sunCol, igniteEnv);
    vec3 colIR  = mix(vec3(1.38, 0.58, 0.18), vec3(1.52, 0.96, 0.42), igniteEnv);
    vec3 colXR  = mix(vec3(0.42, 0.96, 1.65), vec3(0.55, 1.24, 1.98), igniteEnv);
    vec3 colDM  = vec3(0.28, 0.34, 0.86);
    col = colOpt * wOpt + colIR * wIR + colXR * wXR + colDM * wDM;

    float coronaEnv = clamp(preCoreEnv * 0.65 + igniteEnv * mix(0.85, 0.55, matureProg), 0.0, 1.0);
    float alphaOpt = baseOp * 0.034 * coronaEnv * innerVis * earlyFade * zoomVis;
    float bandGain = wOpt * 1.0 + wIR * 1.15 + wXR * 1.45 + wDM * 0.03;
    alpha = alphaOpt * bandGain;
    localRad = mix(0.048 + 0.088 * seed, 0.024 + 0.044 * seed, matureProg) * sizeScale;
    maxPx = mix(108.0, 64.0, matureProg) * u_dpr;
  }

  vec4 camRelPos = u_model * vec4(localPos, 1.0);
  vec4 clip = u_viewProj * camRelPos;
  gl_Position = clip;

  if (alpha < 0.0015 || clip.w <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_alpha = 0.0;
    return;
  }

  float dist = max(1e-4, length(camRelPos.xyz));
  float worldRad = localRad * modelScale;
  float px = (worldRad * u_aspectHeight * 2.15) / dist;
  gl_PointSize = clamp(px, minPx, maxPx);

  v_color = col;
  v_alpha = clamp(alpha, 0.0, 1.0);
}
`;

/**
 * Central G-type star photosphere & 7 sunlit 3D planets (with tilted Saturn rings + planet shadow).
 */
export const NURSERY_PLANET_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec4 a_bOrbit; // rNorm, theta0, orbitSpeed, inclination
layout(location = 1) in vec4 a_bStyle; // radiusScale, hasRing, atmoStrength, bodyType
layout(location = 2) in vec4 a_bColor; // colR, colG, colB, bandContrast

uniform mat4 u_viewProj;
uniform mat4 u_viewRel;
uniform mat4 u_model;
uniform float u_dpr;
uniform float u_u;
uniform float u_tGyr;
uniform float u_timeSec;
uniform float u_zoom;
uniform float u_nurseryZoom;
uniform float u_aspectHeight;
uniform float u_tCollapse;
uniform float u_tIgnite;
uniform float u_tGaps;
uniform float u_tMature;
uniform float u_isActiveNursery;
uniform vec4 u_band;

out vec3 v_color;
out float v_bandContrast;
out float v_hasRing;
out float v_atmoStrength;
out float v_bodyType;
out vec3 v_lightDirView;
out vec3 v_diskUpView;
out float v_visibility;
out float v_igniteProg;
out float v_spinPhase;

void main() {
  float rOrb = a_bOrbit.x;
  float theta0 = a_bOrbit.y;
  float orbSpd = a_bOrbit.z;
  float incl = a_bOrbit.w;

  float radiusScale = a_bStyle.x;
  float hasRing = a_bStyle.y;
  float atmoStrength = a_bStyle.z;
  float bodyType = a_bStyle.w;

  bool isStar = bodyType < 0.5;
  float nVis = smoothstep(0.15, 0.28, u_nurseryZoom) * u_isActiveNursery;
  float igniteProg = smoothstep(u_tIgnite - 0.14, u_tIgnite + 0.08, u_tGyr);
  float starVis = smoothstep(8.66, 8.92, u_tGyr) * nVis;
  float planetVis = smoothstep(u_tIgnite + 0.12, u_tGaps + 0.05, u_tGyr) * nVis;
  float vis = (isStar ? starVis : planetVis) * (1.0 - 0.95 * u_band.w);

  if (vis < 0.005) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_color = vec3(0.0);
    v_bandContrast = 0.0;
    v_hasRing = 0.0;
    v_atmoStrength = 0.0;
    v_bodyType = bodyType;
    v_lightDirView = vec3(0.0, 0.0, 1.0);
    v_diskUpView = vec3(0.0, 1.0, 0.0);
    v_visibility = 0.0;
    v_igniteProg = 0.0;
    v_spinPhase = 0.0;
    return;
  }

  vec3 pLocal = vec3(0.0);
  if (!isStar) {
    float ang = theta0 + orbSpd * (u_timeSec * 0.18 + (u_tGyr - 9.0) * 1.65);
    pLocal = vec3(
      cos(ang) * rOrb,
      sin(ang) * sin(incl) * rOrb,
      sin(ang) * cos(incl) * rOrb
    );
  }

  vec3 starCamRel = (u_model * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 bodyCamRel = (u_model * vec4(pLocal, 1.0)).xyz;
  vec4 clip = u_viewProj * vec4(bodyCamRel, 1.0);
  gl_Position = clip;

  if (clip.w <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    v_visibility = 0.0;
    return;
  }

  vec3 toStar = starCamRel - bodyCamRel;
  float toStarLen = length(toStar);
  vec3 lightDirWorld = toStarLen > 1e-7 ? (toStar / toStarLen) : vec3(0.0, 0.0, 1.0);
  vec3 lightDirView = (u_viewRel * vec4(lightDirWorld, 0.0)).xyz;
  float ldLen = length(lightDirView);
  v_lightDirView = ldLen > 1e-6 ? (lightDirView / ldLen) : vec3(0.0, 0.0, 1.0);

  // Give Saturn a subtle axial obliquity (~22 deg) so rings show dramatic 3D perspective
  vec3 localUp = hasRing > 0.5 ? normalize(vec3(0.28, 0.92, 0.27)) : vec3(0.0, 1.0, 0.0);
  vec3 upWorld = (u_model * vec4(localUp, 0.0)).xyz;
  float upWLen = length(upWorld);
  vec3 upView = (u_viewRel * vec4(upWLen > 1e-7 ? (upWorld / upWLen) : vec3(0.0, 1.0, 0.0), 0.0)).xyz;
  float uvLen = length(upView);
  v_diskUpView = uvLen > 1e-6 ? (upView / uvLen) : vec3(0.0, 1.0, 0.0);

  float modelScale = max(1e-6, length(u_model[0].xyz));
  float dist = max(1e-4, length(bodyCamRel));

  // Accept radiusScale either in disk-normalized units (< 0.15) or relative multiplier (>= 0.15)
  float bodyLocalRad = radiusScale < 0.15 ? radiusScale : radiusScale * 0.014;
  float worldRad = bodyLocalRad * modelScale;
  float px = (worldRad * u_aspectHeight * 2.24) / dist;

  float spherePx = isStar
    ? clamp(px, 6.0 * u_dpr, 96.0 * u_dpr)
    : clamp(px, 3.6 * u_dpr, 64.0 * u_dpr);
  gl_PointSize = hasRing > 0.5 ? spherePx * 2.35 : spherePx;

  v_color = a_bColor.rgb;
  v_bandContrast = a_bColor.w;
  v_hasRing = hasRing;
  v_atmoStrength = atmoStrength;
  v_bodyType = bodyType;
  v_visibility = vis;
  v_igniteProg = igniteProg;
  v_spinPhase = u_timeSec * (isStar ? 0.05 : 0.22) + theta0 * 3.1;
}
`;

export const NURSERY_PLANET_FS = `#version 300 es
precision highp float;

in vec3 v_color;
in float v_bandContrast;
in float v_hasRing;
in float v_atmoStrength;
in float v_bodyType;
in vec3 v_lightDirView;
in vec3 v_diskUpView;
in float v_visibility;
in float v_igniteProg;
in float v_spinPhase;

uniform vec4 u_band;

out vec4 fragColor;

vec3 safeHdr(vec3 c) {
  return vec3(
    !(c.r >= 0.0) ? 0.0 : min(c.r, 3.5),
    !(c.g >= 0.0) ? 0.0 : min(c.g, 3.5),
    !(c.b >= 0.0) ? 0.0 : min(c.b, 3.5)
  );
}

void main() {
  float wOpt = u_band.x;
  float wIR  = u_band.y;
  float wXR  = u_band.z;
  float wDM  = u_band.w;

  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2All = dot(c, c);
  if (r2All > 1.0) discard;

  float vis = clamp(v_visibility, 0.0, 1.0);
  if (vis < 0.005) discard;

  // Central G-type star / hydrostatic protocore (drawn additively in Pass F4)
  if (v_bodyType < 0.5) {
    float r = sqrt(r2All);
    float core = exp(-r2All * 4.8);
    float halo = pow(max(0.0, 1.0 - r), 1.65);
    float gran = 0.95 + 0.05 * sin(c.x * 16.0 + v_spinPhase) * cos(c.y * 14.0 - v_spinPhase * 0.7);
    vec3 protoCore = vec3(1.18, 0.48, 0.15);
    vec3 g2vSun = vec3(1.42, 1.15, 0.74);
    vec3 starOpt = mix(protoCore, g2vSun, v_igniteProg) * (core * 0.78 + halo * 0.42) * gran;
    vec3 starIR  = mix(vec3(1.28, 0.56, 0.18), vec3(1.48, 0.98, 0.42), v_igniteProg) * (core * 0.85 + halo * 0.56) * gran;
    float limb = pow(max(0.0, r), 1.6) * (1.0 - smoothstep(0.72, 1.0, r));
    vec3 starXR  = vec3(0.45, 1.10, 1.90) * (core * 0.42 + limb * 1.45 + halo * 0.65) * gran;
    vec3 starDM  = vec3(0.32, 0.38, 0.92) * (core * 0.35 + halo * 0.25);
    vec3 photosphere = (starOpt * wOpt + starIR * wIR + starXR * wXR + starDM * wDM) * vis;
    fragColor = vec4(safeHdr(photosphere), vis * halo);
    return;
  }

  float rPlanet = v_hasRing > 0.5 ? (1.0 / 2.35) : 1.0;
  vec2 sc = c / rPlanet;
  float r2 = dot(sc, sc);
  float rS = sqrt(r2);
  bool onPlanet = rS <= 1.0;

  vec3 L = length(v_lightDirView) > 1e-6 ? normalize(v_lightDirView) : vec3(0.0, 0.0, 1.0);
  vec3 Nring = length(v_diskUpView) > 1e-6 ? normalize(v_diskUpView) : vec3(0.0, 1.0, 0.0);

  // Evaluate planet sphere shading
  vec3 planetCol = vec3(0.0);
  float planetA = 0.0;
  float zSphere = -10.0;

  if (onPlanet) {
    zSphere = sqrt(max(0.0, rPlanet * rPlanet - dot(c, c)));
    // Flip gl_PointCoord.y (0 top, 1 bottom) into view-space +Y up
    vec3 N = normalize(vec3(sc.x, -sc.y, sqrt(max(0.0, 1.0 - r2))));
    float lat = dot(N, Nring);
    vec3 baseCol = max(vec3(0.0), v_color);
    float latPattern = 0.0;

    if (v_bodyType > 1.5) {
      // Gas / ice giant latitudinal zonal bands
      float b1 = sin(lat * 18.0 + sin(lat * 6.5) * 0.65);
      float b2 = sin(lat * 40.0 + v_spinPhase * 0.25);
      latPattern = (0.68 * b1 + 0.32 * b2) * clamp(v_bandContrast, 0.0, 1.0);
      vec3 lightBand = baseCol * 1.18 + vec3(0.06, 0.04, 0.02);
      vec3 darkBand = baseCol * 0.72;
      baseCol = mix(darkBand, lightBand, 0.5 + 0.5 * latPattern);
    } else {
      // Rocky planet subtle continents/oceans or dusty terrain variation
      float n1 = sin(N.x * 7.5 + v_spinPhase + sin(N.y * 5.2) * 1.4) * cos(N.z * 6.8 - v_spinPhase * 0.4);
      float n2 = cos(N.y * 13.0 + N.x * 9.0) * 0.5 + 0.5;
      float isEarthLike = smoothstep(1.08, 1.35, baseCol.b / max(0.05, baseCol.r));
      vec3 landCol = vec3(0.28, 0.42, 0.24);
      vec3 cloudCol = vec3(0.86, 0.90, 0.95);
      vec3 earthVar = mix(baseCol, landCol, smoothstep(0.18, 0.52, n1) * 0.65);
      earthVar = mix(earthVar, cloudCol, smoothstep(0.62, 0.88, n2 * 0.7 + n1 * 0.3) * 0.48);
      vec3 dryVar = baseCol * (0.86 + 0.28 * clamp(0.5 + 0.5 * n1, 0.0, 1.0));
      baseCol = mix(dryVar, earthVar, isEarthLike);
    }

    float ndl = dot(N, L);
    float diff = smoothstep(-0.08, 0.88, ndl);
    float fres = pow(max(0.0, 1.0 - max(0.0, N.z)), 3.2);
    float atmoMask = fres * smoothstep(-0.18, 0.55, ndl) * clamp(v_atmoStrength, 0.0, 1.5);
    vec3 atmoTint = mix(vec3(0.45, 0.72, 1.15), baseCol * 1.25, 0.45);
    vec3 litOpt = baseCol * (0.035 + 1.12 * diff) + atmoTint * atmoMask * 0.72;

    // Infrared: warm planetary thermal self-emission & Kelvin-Helmholtz giant bands
    vec3 irBase = v_bodyType > 1.5
      ? mix(vec3(0.95, 0.24, 0.10), vec3(1.48, 0.78, 0.24), clamp(0.5 + 0.5 * latPattern, 0.0, 1.0))
      : mix(vec3(0.88, 0.38, 0.14), baseCol * vec3(1.25, 0.82, 0.44), 0.35);
    vec3 litIR = irBase * (0.28 + 0.88 * diff)
               + vec3(1.28, 0.62, 0.22) * fres * clamp(v_atmoStrength, 0.0, 1.5) * 0.42;

    // X-Ray / Radio: dimmed reflected sunlight + polar X-ray auroral ovals & synchrotron limb
    vec3 litXR = baseCol * vec3(0.45, 0.62, 0.95) * (0.02 + 0.18 * diff);
    float auroraOval = smoothstep(0.72, 0.84, abs(lat)) * (1.0 - smoothstep(0.92, 0.99, abs(lat)));
    float azN = (abs(N.x) + abs(N.y)) > 1e-5 ? atan(N.y, N.x) : 0.0;
    float auroraWave = 0.65 + 0.35 * sin(azN * 6.0 + v_spinPhase * 2.2);
    vec3 auroraCol = mix(vec3(0.28, 1.15, 1.85), vec3(0.86, 0.38, 1.68), smoothstep(0.76, 0.92, abs(lat)));
    litXR += auroraCol * auroraOval * auroraWave * (v_bodyType > 1.5 ? 1.45 : 0.85 * clamp(v_atmoStrength, 0.15, 1.2));
    float synchLimb = fres * (v_bodyType > 1.5 ? 1.25 : 0.30 * clamp(v_atmoStrength, 0.0, 1.2));
    litXR += vec3(0.32, 0.82, 1.68) * synchLimb;

    vec3 litDM = vec3(0.22, 0.26, 0.68) * (0.15 + 0.45 * fres);
    vec3 lit = litOpt * wOpt + litIR * wIR + litXR * wXR + litDM * wDM;

    planetCol = safeHdr(lit);
    planetA = (1.0 - smoothstep(0.90, 1.0, rS)) * vis;
  }

  // Evaluate tilted concentric rings (Saturn analog)
  vec3 ringCol = vec3(0.0);
  float ringA = 0.0;
  float zRing = -10.0;
  bool onRing = false;

  if (v_hasRing > 0.5) {
    float edgeOnFade = smoothstep(0.02, 0.09, abs(Nring.z));
    float nzSafe = abs(Nring.z) > 0.02 ? Nring.z : (Nring.z >= 0.0 ? 0.02 : -0.02);
    zRing = -(c.x * Nring.x - c.y * Nring.y) / nzSafe;
    vec3 ringPt = vec3(c.x, -c.y, zRing);
    float rRing = length(ringPt);

    if (rRing >= 0.54 && rRing <= 0.96 && edgeOnFade > 0.005) {
      onRing = true;
      float outerFade = (1.0 - smoothstep(0.92, 0.96, rRing)) * smoothstep(0.54, 0.58, rRing);
      // Crisp Cassini-like division + subtle Encke gap
      float cassini = 1.0 - (1.0 - smoothstep(0.012, 0.032, abs(rRing - 0.785))) * 0.88;
      float encke = 1.0 - (1.0 - smoothstep(0.005, 0.013, abs(rRing - 0.905))) * 0.52;
      float band = 0.76 + 0.16 * sin(rRing * 82.0) + 0.08 * sin(rRing * 170.0);
      vec3 icyCol = mix(vec3(0.84, 0.76, 0.62), vec3(0.68, 0.64, 0.58), smoothstep(0.62, 0.92, rRing));

      // Planet shadow falling across the back of the ring
      float tL = dot(ringPt, L);
      vec3 perp = ringPt - L * tL;
      float ringShadow = tL < 0.0 ? smoothstep(rPlanet * 0.90, rPlanet * 1.05, length(perp)) : 1.0;

      vec3 rOpt = icyCol * band * (0.06 + 1.08 * ringShadow);
      vec3 rIR  = mix(vec3(1.18, 0.48, 0.16), vec3(1.42, 0.78, 0.30), clamp(band * 0.8, 0.0, 1.0)) * (0.34 + 0.72 * ringShadow);
      vec3 rXR  = mix(vec3(0.24, 0.68, 1.05), vec3(0.45, 0.92, 1.38), clamp(band * 0.8, 0.0, 1.0)) * (0.10 + 0.32 * ringShadow);
      vec3 rDM  = vec3(0.20, 0.26, 0.64) * 0.25;
      ringCol = safeHdr(rOpt * wOpt + rIR * wIR + rXR * wXR + rDM * wDM);
      ringA = clamp(outerFade * cassini * encke * edgeOnFade * 0.78 * vis, 0.0, 0.92);
    }
  }

  // Exact front/back depth ordering between ring plane and planet sphere
  if (onRing && onPlanet) {
    if (zRing > zSphere) {
      // Front ring over planet
      vec3 compCol = mix(planetCol, ringCol, ringA);
      fragColor = vec4(safeHdr(compCol), max(planetA, ringA));
    } else {
      // Planet sphere occludes back ring
      vec3 compCol = mix(ringCol, planetCol, planetA);
      fragColor = vec4(safeHdr(compCol), max(planetA, ringA));
    }
  } else if (onPlanet) {
    fragColor = vec4(planetCol, planetA);
  } else if (onRing) {
    fragColor = vec4(ringCol, ringA);
  } else {
    discard;
  }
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
  c = vec3(
    !(c.r >= 0.0) ? 0.0 : min(c.r, 12.0),
    !(c.g >= 0.0) ? 0.0 : min(c.g, 12.0),
    !(c.b >= 0.0) ? 0.0 : min(c.b, 12.0)
  );
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float soft = clamp((luma - u_threshold + 0.35) / 0.70, 0.0, 1.0);
  float contrib = max(luma - u_threshold, soft * soft * 0.35);
  contrib /= max(luma, 1e-4);
  fragColor = vec4(c * clamp(contrib, 0.0, 1.0), 1.0);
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
  bloom = vec3(
    !(bloom.r >= 0.0) ? 0.0 : min(bloom.r, 8.0),
    !(bloom.g >= 0.0) ? 0.0 : min(bloom.g, 8.0),
    !(bloom.b >= 0.0) ? 0.0 : min(bloom.b, 8.0)
  );

  // Extra radiant flare right around the Big Bang singularity
  float bangBoost = 1.0 + 0.55 * exp(-u_u * 35.0);
  vec3 hdr = (scene + bloom * u_bloomStrength * bangBoost) * u_exposure;
  hdr = vec3(
    !(hdr.r >= 0.0) ? 0.0 : min(hdr.r, 24.0),
    !(hdr.g >= 0.0) ? 0.0 : min(hdr.g, 24.0),
    !(hdr.b >= 0.0) ? 0.0 : min(hdr.b, 24.0)
  );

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
