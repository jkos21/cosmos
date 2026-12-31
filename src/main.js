/**
 * Application orchestrator for the interactive universe evolution simulator.
 */

import {
  TIME_KNOTS,
  WAVELENGTH_BANDS,
  getCosmologyState,
  getHudCaption,
  evalPostProcessParams,
  getNurseryStageLabel,
  formatCosmicTime,
  formatRedshift,
  formatTemperature,
  smoothstep,
} from './cosmology.js';
import { generateCosmicWeb, getGalaxyWorldPosition } from './cosmic-web.js';
import { generateGalaxySystem, generateGalaxyLOD } from './galaxy-sim.js';
import { generateNurserySystem, getNurseryWorldPosition } from './nursery-sim.js';
import { NURSERY_DIST, OrbitZoomCamera } from './camera.js';
import { UniverseRenderer } from './renderer.js';
import { CosmicAudioEngine } from './audio.js';
import { pingFeature } from './featurePing.js';

const BASE_TIMELINE_RATE = 1.0 / 38.0; // Full Big Bang -> Today traversal in ~38s at 1×
const SPEEDS = [0.5, 1, 2];

const PAUSE_ICON = `
  <rect x="5" y="4" width="3.5" height="12" rx="1" />
  <rect x="11.5" y="4" width="3.5" height="12" rx="1" />
`;
const PLAY_ICON = `
  <path d="M6.5 4.2a.75.75 0 0 1 1.13-.65l9 5.8a.75.75 0 0 1 0 1.3l-9 5.8A.75.75 0 0 1 6.5 15.8V4.2Z" />
`;
const AUDIO_MUTED_ICON = `
  <path d="M9.25 4.75 5.75 7.5H3.25v5h2.5l3.5 2.75V4.75Z" fill="currentColor" stroke="none" />
  <path d="m13.25 8 3.5 4m0-4-3.5 4" />
`;
const AUDIO_ACTIVE_ICON = `
  <path d="M9.25 4.75 5.75 7.5H3.25v5h2.5l3.5 2.75V4.75Z" fill="currentColor" stroke="none" />
  <path d="M12.9 7.35a3.7 3.7 0 0 1 0 5.3" />
  <path d="M15.15 5.25a6.65 6.65 0 0 1 0 9.5" />
`;

function pickNearestStep(raw, steps) {
  let best = steps[0];
  for (const s of steps) {
    if (Math.abs(Math.log(s / raw)) < Math.abs(Math.log(best / raw))) best = s;
  }
  return best;
}

function pickNiceScaleBar(distanceWorld, aVis, cssHeight, fovRad) {
  // Smooth log-interpolated physical calibration across Mpc -> kpc -> pc -> AU
  const worldHeight = 2 * distanceWorld * Math.tan(fovRad * 0.5);
  const pxPerWorld = cssHeight / Math.max(1e-8, worldHeight);
  const targetPx = 76;
  const barWorld = targetPx / pxPerWorld;

  const lnDist = Math.log(Math.max(1e-8, distanceWorld));
  const knots = [
    [Math.log(0.0038), Math.log(0.0881)], // AU solar system regime
    [Math.log(0.045), Math.log(380.0)],   // pc molecular cloud regime (NURSERY_CLOUD_DIST ≈ 0.042)
    [Math.log(1.92), Math.log(42000.0)],  // kpc galaxy regime (1 world unit ≈ 42 kpc)
    [Math.log(25.0), Math.log(1e6 / Math.max(0.08, aVis * 0.45 + 0.55))], // Mpc cosmic web regime
  ];

  let lnPcPerWorld;
  if (lnDist <= knots[0][0]) {
    lnPcPerWorld = knots[0][1];
  } else if (lnDist >= knots[knots.length - 1][0]) {
    lnPcPerWorld = knots[knots.length - 1][1];
  } else {
    lnPcPerWorld = knots[0][1];
    for (let i = 0; i < knots.length - 1; i++) {
      const [x0, y0] = knots[i];
      const [x1, y1] = knots[i + 1];
      if (lnDist >= x0 && lnDist <= x1) {
        const t = (lnDist - x0) / (x1 - x0);
        lnPcPerWorld = y0 + t * (y1 - y0);
        break;
      }
    }
  }

  const rawPc = barWorld * Math.exp(lnPcPerWorld);
  let raw;
  let best;
  let label;

  if (rawPc >= 5e5) {
    raw = rawPc / 1e6;
    best = pickNearestStep(raw, [0.5, 1, 2, 5, 10, 20, 50, 100]);
    label = `${best < 1 ? best.toFixed(1) : best} Mpc`;
  } else if (rawPc >= 500) {
    raw = rawPc / 1e3;
    best = pickNearestStep(raw, [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500]);
    label = `${best < 1 ? best.toFixed(1) : best} kpc`;
  } else if (rawPc >= 0.1) {
    raw = rawPc;
    best = pickNearestStep(raw, [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500]);
    label = `${best < 1 ? best.toFixed(1) : best} pc`;
  } else {
    raw = rawPc * 206264.8;
    best = pickNearestStep(raw, [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]);
    const formatted =
      best < 1 ? best.toFixed(1) : best >= 1000 ? best.toLocaleString('en-US') : best;
    label = `${formatted} AU`;
  }

  const widthPx = Math.max(38, Math.min(120, (best / raw) * targetPx));
  return { label, widthPx };
}

function init() {
  const canvas = document.getElementById('sim-canvas');
  const fallback = document.getElementById('webgl-fallback');
  const timeDisplay = document.getElementById('time-display');
  const epochNameEl = document.getElementById('epoch-name');
  const redshiftEl = document.getElementById('redshift-display');
  const tempEl = document.getElementById('temp-display');
  const wavelengthEl = document.getElementById('wavelength-display');
  const wavelengthToolbar = document.getElementById('wavelength-toolbar');
  const bandButtons = wavelengthToolbar
    ? [...wavelengthToolbar.querySelectorAll('.band-btn')]
    : [];
  const captionEl = document.getElementById('epoch-caption');
  const scalePillGroup = document.getElementById('scale-pill-group');
  const zoomTierWebBtn = document.getElementById('zoom-tier-web');
  const zoomTierGalaxyBtn = document.getElementById('zoom-tier-galaxy');
  const zoomTierNurseryBtn = document.getElementById('zoom-tier-nursery');
  const scaleLabelEl = document.getElementById('scale-bar-label');
  const scaleLineEl = document.getElementById('scale-bar-line');
  const galaxyLabelEl = document.getElementById('galaxy-label');
  const playToggle = document.getElementById('play-toggle');
  const playIcon = document.getElementById('play-icon');
  const audioToggle = document.getElementById('audio-toggle');
  const audioIcon = document.getElementById('audio-icon');
  const speedToggle = document.getElementById('speed-toggle');
  const slider = document.getElementById('timeline-slider');
  const timelineShell = document.querySelector('.timeline-shell');
  const hudTopRight = document.querySelector('.hud-top-right');
  const ticksContainer = document.getElementById('timeline-ticks');
  const markersContainer = document.getElementById('galaxy-markers');
  const nurseryMarkersContainer = document.getElementById('nursery-markers');

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Generate procedural 3D spectral cosmic web, single-galaxy, and star-nursery particle systems
  const cosmicData = generateCosmicWeb(20261219);
  const galaxyData = generateGalaxySystem();
  const lodData = generateGalaxyLOD();
  const nurseryData = generateNurserySystem();

  let renderer;
  try {
    renderer = new UniverseRenderer(canvas, cosmicData, galaxyData, lodData, nurseryData);
  } catch (err) {
    console.error(err);
    fallback.hidden = false;
    return;
  }

  const camera = new OrbitZoomCamera();
  const audio = new CosmicAudioEngine({ reducedMotion: prefersReducedMotion });
  window.__cosmosAudio = audio;
  let activeGalaxy = cosmicData.featuredGalaxies[0];
  let activeNursery = nurseryData.anchors[0];

  // Reusable scratch vectors & previous-frame anchor trackers to avoid per-frame allocations
  const tmpNurseryPos = [0, 0, 0];
  const tmpMarkerPos = [0, 0, 0];
  const tmpGoal = [0, 0, 0];
  const tmpPrevAnchor = [0, 0, 0];
  const tmpCurrAnchor = [0, 0, 0];
  let prevCosmoState = null;
  let prevTrackedGalaxy = null;
  let prevTrackedNursery = null;
  let prevWGal = 0;
  let prevWNur = 0;

  function evalTrackedTarget(cosmoState, galaxy, nursery, wGal, wNur, out) {
    if (wGal <= 0) {
      out[0] = 0;
      out[1] = 0;
      out[2] = 0;
      return out;
    }
    const factor = cosmoState.webGrowth * 0.92;
    const aVis = cosmoState.aVis;
    const gx = (galaxy.qx + galaxy.dx * factor) * aVis;
    const gy = (galaxy.qy + galaxy.dy * factor) * aVis;
    const gz = (galaxy.qz + galaxy.dz * factor) * aVis;
    if (wNur <= 0) {
      out[0] = gx;
      out[1] = gy;
      out[2] = gz;
      return out;
    }
    const nPos = getNurseryWorldPosition(nursery, galaxy, cosmoState, tmpNurseryPos);
    out[0] = gx + (nPos[0] - gx) * wNur;
    out[1] = gy + (nPos[1] - gy) * wNur;
    out[2] = gz + (nPos[2] - gz) * wNur;
    return out;
  }

  // Simulation state
  let u = prefersReducedMotion ? 0.65 : 0.0;
  let playing = !prefersReducedMotion;
  let speedIdx = 1; // 1×
  let elapsedSec = 0;
  let targetTier = 'cosmic'; // 'cosmic' | 'galaxy' | 'nursery'
  let switchTransitionSec = 0;
  let snapNextFrame = false;
  let isDragging = false;
  let isScrubbing = false;
  let lastFrameMs = performance.now();
  let lastZoomTierUi = null;
  let activeBandIdx = 0;
  const bandWeights = new Float32Array([1, 0, 0, 0]);
  const targetBandWeights = new Float32Array([1, 0, 0, 0]);

  // Modern Web Guidance roving-tabindex fallback ONLY when native focusgroup is unsupported
  const useRovingTabindex =
    Boolean(wavelengthToolbar) && !('focusGroup' in HTMLElement.prototype);
  if (useRovingTabindex && bandButtons.length > 0) {
    const initialBandId = WAVELENGTH_BANDS[activeBandIdx]?.id;
    bandButtons.forEach((btn, i) => {
      const isMatch = initialBandId ? btn.dataset.band === initialBandId : i === activeBandIdx;
      btn.tabIndex = isMatch ? 0 : -1;
    });

    wavelengthToolbar.addEventListener('focusin', (e) => {
      const focused = e.target.closest('.band-btn');
      if (!focused || !wavelengthToolbar.contains(focused)) return;
      for (const btn of bandButtons) {
        btn.tabIndex = btn === focused ? 0 : -1;
      }
    });

    wavelengthToolbar.addEventListener('keydown', (e) => {
      const current = e.target.closest('.band-btn');
      const curIdx = bandButtons.indexOf(current);
      if (curIdx === -1) return;

      const isRtl = getComputedStyle(wavelengthToolbar).direction === 'rtl';
      let nextIdx = -1;
      if (e.key === 'ArrowRight') {
        nextIdx = (curIdx + (isRtl ? -1 : 1) + bandButtons.length) % bandButtons.length;
      } else if (e.key === 'ArrowLeft') {
        nextIdx = (curIdx + (isRtl ? 1 : -1) + bandButtons.length) % bandButtons.length;
      } else if (e.key === 'Home') {
        nextIdx = 0;
      } else if (e.key === 'End') {
        nextIdx = bandButtons.length - 1;
      } else {
        return; // Leave Tab, Enter, Space untouched
      }

      e.preventDefault();
      bandButtons[nextIdx].focus();
    });
  }

  function setWavelengthBand(idx, { track = true } = {}) {
    const len = WAVELENGTH_BANDS.length;
    const clampedIdx = Math.max(0, Math.min(len - 1, idx));
    activeBandIdx = clampedIdx;
    const band = WAVELENGTH_BANDS[activeBandIdx];

    if (track) {
      pingFeature('wavelength-filter');
    }

    for (let i = 0; i < targetBandWeights.length; i++) {
      targetBandWeights[i] = i === activeBandIdx ? 1.0 : 0.0;
    }
    if (prefersReducedMotion) {
      bandWeights.set(targetBandWeights);
    }

    for (const btn of bandButtons) {
      btn.setAttribute('aria-pressed', btn.dataset.band === band.id ? 'true' : 'false');
    }

    if (wavelengthEl) {
      wavelengthEl.textContent = band.telemetry;
      wavelengthEl.dataset.band = band.id;
    }

    updateHUD(getCosmologyState(u));
  }

  bandButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = WAVELENGTH_BANDS.findIndex((b) => b.id === btn.dataset.band);
      if (idx !== -1) {
        setWavelengthBand(idx);
      }
    });
  });

  // Build clickable epoch tick marks
  const tickButtons = TIME_KNOTS.map((knot) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tick-btn';
    btn.style.left = `${knot.u * 100}%`;
    if (knot.edge) btn.dataset.edge = knot.edge;
    if (knot.minor) btn.dataset.minor = 'true';
    btn.innerHTML = `<span class="tick-label">${knot.label}</span><span class="tick-time">${knot.shortTime}</span>`;
    btn.addEventListener('click', () => {
      u = knot.u;
      snapNextFrame = true;
      syncSliderFromState();
      updateHUD(getCosmologyState(u));
    });
    ticksContainer.appendChild(btn);
    return { knot, btn };
  });

  // Build clickable projected DOM galaxy reticles for cosmic web view
  const markerNodes = cosmicData.featuredGalaxies.map((galaxy, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `galaxy-marker${i === 0 ? ' is-primary' : ''}`;
    btn.setAttribute('aria-label', `Zoom into ${galaxy.name}, ${galaxy.type}`);
    btn.innerHTML = `<span class="marker-ring"></span><span class="marker-name">${galaxy.name}</span>`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      selectAndZoomGalaxy(galaxy);
    });
    markersContainer.appendChild(btn);
    return { galaxy, btn };
  });

  // Build clickable projected DOM star-nursery reticles inside the active galaxy
  const nurseryMarkerNodes = nurseryData.anchors.map((anchor, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `galaxy-marker nursery-marker${i === 0 ? ' is-primary' : ''}`;
    btn.setAttribute('aria-label', `Zoom into ${anchor.name}, star nursery`);
    btn.innerHTML = `<span class="marker-ring nursery-ring"></span><span class="marker-name">${anchor.name}</span>`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      selectAndZoomNursery(anchor);
    });
    nurseryMarkersContainer.appendChild(btn);
    return { anchor, btn };
  });

  function selectAndZoomGalaxy(galaxy) {
    pingFeature('scale-galaxy');
    activeGalaxy = galaxy;
    targetTier = 'galaxy';
    switchTransitionSec = 0.95;
    camera.focusGalaxy(0.54);
    for (const m of markerNodes) {
      m.btn.classList.toggle('is-selected', m.galaxy.id === galaxy.id);
    }
    updateScaleButtonUI();
  }

  function selectAndZoomNursery(anchor) {
    pingFeature('scale-nursery');
    activeNursery = anchor;
    targetTier = 'nursery';
    switchTransitionSec = 0.95;

    // Frame the nursery disk from ~38 deg above its actual world normal so
    // concentric dust gaps, bipolar jets, and sunlit planets never land edge-on.
    const gx = activeGalaxy.tilt[0];
    const gz = activeGalaxy.tilt[1];
    const lx = anchor.localTilt[0];
    const lz = anchor.localTilt[1];
    const cgx = Math.cos(gx), sgx = Math.sin(gx);
    const cgz = Math.cos(gz), sgz = Math.sin(gz);
    const clx = Math.cos(lx), slx = Math.sin(lx);
    const clz = Math.cos(lz), slz = Math.sin(lz);
    // Local up [0, 1, 0] rotated by Rz(lx/lz) * Rx(lx)
    const nlx = -slz * clx;
    const nly = clz * clx;
    const nlz = slx;
    // Rotate by galaxy R = Rz(gz) * Rx(gx)
    const nwx = cgz * nlx - sgz * cgx * nly + sgz * sgx * nlz;
    const nwy = sgz * nlx + cgz * cgx * nly - cgz * sgx * nlz;
    const nwz = sgx * nly + cgx * nlz;
    // Pick camera direction ~38 deg tilted off the disk normal toward upper-right
    const tiltRad = 0.86; // angle from disk normal (~49 deg from pole => ~41 deg above disk plane)
    const uX = Math.abs(nwy) < 0.9 ? 0 : 1;
    const uY = Math.abs(nwy) < 0.9 ? 1 : 0;
    const uZ = 0;
    let tx = uY * nwz - uZ * nwy;
    let ty = uZ * nwx - uX * nwz;
    let tz = uX * nwy - uY * nwx;
    const tLen = Math.hypot(tx, ty, tz) || 1;
    tx /= tLen; ty /= tLen; tz /= tLen;
    const vx = nwx * Math.cos(tiltRad) + tx * Math.sin(tiltRad);
    const vy = Math.max(0.18, Math.min(0.88, nwy * Math.cos(tiltRad) + ty * Math.sin(tiltRad)));
    const vz = nwz * Math.cos(tiltRad) + tz * Math.sin(tiltRad);
    const vLen = Math.hypot(vx, vy, vz) || 1;
    const pitch = Math.asin(Math.max(-0.98, Math.min(0.98, vy / vLen)));
    const yaw = Math.atan2(vx / vLen, vz / vLen);

    camera.targetYaw = yaw;
    camera.focusNursery(pitch);
    for (const m of nurseryMarkerNodes) {
      m.btn.classList.toggle('is-selected', m.anchor.id === anchor.id);
    }
    updateScaleButtonUI();
  }

  function zoomToCosmicWeb() {
    targetTier = 'cosmic';
    switchTransitionSec = 0.95;
    camera.zoomOutToWeb();
    updateScaleButtonUI();
  }

  function updateScaleButtonUI() {
    const tier = camera.zoomTier;
    if (lastZoomTierUi === tier) return;
    if (lastZoomTierUi !== null) {
      if (tier === 'galaxy') pingFeature('scale-galaxy');
      else if (tier === 'nursery') pingFeature('scale-nursery');
    }
    lastZoomTierUi = tier;
    const states = [
      [zoomTierWebBtn, tier === 'cosmic'],
      [zoomTierGalaxyBtn, tier === 'galaxy'],
      [zoomTierNurseryBtn, tier === 'nursery'],
    ];
    for (const [btn, active] of states) {
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function syncPlayUI() {
    playIcon.innerHTML = playing ? PAUSE_ICON : PLAY_ICON;
    playToggle.setAttribute('aria-label', playing ? 'Pause simulation' : 'Play simulation');
  }

  function syncAudioUI(active) {
    if (audioToggle) {
      audioToggle.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    if (audioIcon) {
      audioIcon.innerHTML = active ? AUDIO_ACTIVE_ICON : AUDIO_MUTED_ICON;
    }
  }

  async function toggleAudio() {
    const active = await audio.toggle();
    if (active) {
      pingFeature('soundscape-audio');
    }
    syncAudioUI(active);
  }

  function syncSliderFromState() {
    const val = Math.round(u * 10000) / 10;
    slider.value = String(val);
    slider.style.setProperty('--attr-min', slider.min || '0');
    slider.style.setProperty('--attr-max', slider.max || '1000');
    slider.style.setProperty('--control-value', slider.value);
  }

  function updateHUD(state) {
    const timeStr = formatCosmicTime(state.tGyr, state.u);
    timeDisplay.textContent = timeStr;
    epochNameEl.textContent = state.epoch.name;
    redshiftEl.textContent = formatRedshift(state.z, state.u);
    tempEl.textContent = formatTemperature(state.tCmbK, state.u);
    slider.setAttribute('aria-valuetext', `${state.epoch.name}, ${timeStr}`);

    const tier = camera.zoomTier;
    captionEl.textContent = getHudCaption(state, tier, WAVELENGTH_BANDS[activeBandIdx].id);
    if (tier === 'nursery') {
      galaxyLabelEl.hidden = false;
      galaxyLabelEl.textContent = `${activeGalaxy.name} · ${activeNursery.name} · ${getNurseryStageLabel(state.tGyr)}`;
    } else if (tier === 'galaxy') {
      galaxyLabelEl.hidden = false;
      galaxyLabelEl.textContent = `${activeGalaxy.name} · ${activeGalaxy.type}`;
    } else {
      galaxyLabelEl.hidden = true;
    }

    // Highlight nearest epoch tick
    let nearestIdx = 0;
    let bestD = Infinity;
    for (let i = 0; i < tickButtons.length; i++) {
      const d = Math.abs(state.u - tickButtons[i].knot.u);
      if (d < bestD) {
        bestD = d;
        nearestIdx = i;
      }
    }
    tickButtons.forEach((tb, i) => {
      tb.btn.classList.toggle('is-active', i === nearestIdx);
    });

    const scale = pickNiceScaleBar(
      camera.distance,
      state.aVis,
      window.innerHeight,
      camera.fovRad
    );
    scaleLabelEl.textContent = scale.label;
    scaleLineEl.style.width = `${scale.widthPx.toFixed(1)}px`;
  }

  function updateGalaxyMarkers(state) {
    const zoom = camera.zoomFactor;
    const visEnv =
      Math.max(0, 1 - Math.max(0, (zoom - 0.14) / 0.28)) *
      Math.min(1, Math.max(0, (state.u - 0.26) / 0.16));

    const w = window.innerWidth;
    const h = window.innerHeight;

    for (const { galaxy, btn } of markerNodes) {
      if (visEnv < 0.02) {
        btn.style.opacity = '0';
        btn.style.pointerEvents = 'none';
        continue;
      }
      const gPos = getGalaxyWorldPosition(galaxy, state.aVis, state.webGrowth);
      const screen = camera.projectToScreen(gPos, w, h);
      if (!screen || screen.y < 76 || screen.y > h - 108 || screen.x < 30 || screen.x > w - 30) {
        btn.style.opacity = '0';
        btn.style.pointerEvents = 'none';
        continue;
      }
      btn.style.opacity = String(visEnv.toFixed(3));
      btn.style.pointerEvents = 'auto';
      btn.style.transform = `translate(${screen.x.toFixed(1)}px, ${screen.y.toFixed(1)}px) translate(-50%, -50%)`;
    }
  }

  function updateNurseryMarkers(state) {
    const zoom = camera.zoomFactor;
    const nZoom = camera.nurseryZoomFactor;
    const visEnv =
      smoothstep(0.45, 0.72, zoom) *
      (1.0 - smoothstep(0.18, 0.52, nZoom)) *
      smoothstep(1.2, 2.6, state.tGyr);

    const w = window.innerWidth;
    const h = window.innerHeight;

    for (const { anchor, btn } of nurseryMarkerNodes) {
      if (visEnv < 0.02) {
        btn.style.opacity = '0';
        btn.style.pointerEvents = 'none';
        continue;
      }
      const nPos = getNurseryWorldPosition(anchor, activeGalaxy, state, tmpMarkerPos);
      const screen = camera.projectToScreen(nPos, w, h);
      if (!screen || screen.y < 76 || screen.y > h - 108 || screen.x < 30 || screen.x > w - 30) {
        btn.style.opacity = '0';
        btn.style.pointerEvents = 'none';
        continue;
      }
      btn.style.opacity = String(visEnv.toFixed(3));
      btn.style.pointerEvents = 'auto';
      btn.style.transform = `translate(${screen.x.toFixed(1)}px, ${screen.y.toFixed(1)}px) translate(-50%, -50%)`;
    }
  }

  // Controls event handlers
  zoomTierWebBtn.addEventListener('click', () => {
    zoomToCosmicWeb();
  });

  zoomTierGalaxyBtn.addEventListener('click', () => {
    selectAndZoomGalaxy(activeGalaxy);
  });

  zoomTierNurseryBtn.addEventListener('click', () => {
    selectAndZoomNursery(activeNursery);
  });

  playToggle.addEventListener('click', () => {
    if (!playing && u >= 0.998) {
      u = 0;
    }
    playing = !playing;
    syncPlayUI();
  });

  if (audioToggle) {
    audioToggle.addEventListener('click', () => {
      toggleAudio();
    });
  }

  document.addEventListener('visibilitychange', () => {
    audio.handleVisibilityChange(document.hidden);
  });

  speedToggle.addEventListener('click', () => {
    speedIdx = (speedIdx + 1) % SPEEDS.length;
    const s = SPEEDS[speedIdx];
    speedToggle.textContent = `${s}×`;
    speedToggle.setAttribute('aria-label', `Playback speed ${s}x. Click to change.`);
  });

  // Pointer orbit, two-finger pinch zoom & timeline scrubbing isolation
  const pointers = new Map();
  let lastPinchDist = null;

  function clearCanvasPointers() {
    for (const pid of pointers.keys()) {
      try {
        if (canvas.hasPointerCapture(pid)) {
          canvas.releasePointerCapture(pid);
        }
      } catch {}
    }
    pointers.clear();
    lastPinchDist = null;
    isDragging = false;
  }

  function endScrubbing() {
    isScrubbing = false;
  }

  for (const hudSurface of [timelineShell, hudTopRight]) {
    if (!hudSurface) continue;
    hudSurface.addEventListener('pointerdown', (e) => {
      clearCanvasPointers();
      e.stopPropagation();
    });
    hudSurface.addEventListener('dblclick', (e) => {
      e.stopPropagation();
    });
  }

  slider.addEventListener('pointerdown', () => {
    isScrubbing = true;
    clearCanvasPointers();
  });

  slider.addEventListener('input', () => {
    isScrubbing = true;
    u = Math.max(0, Math.min(1, Number(slider.value) / 1000));
    slider.style.setProperty('--control-value', slider.value);
    updateHUD(getCosmologyState(u));
  });

  slider.addEventListener('change', endScrubbing);
  slider.addEventListener('blur', endScrubbing);
  slider.addEventListener('lostpointercapture', endScrubbing);
  window.addEventListener('pointerup', endScrubbing);
  window.addEventListener('pointercancel', endScrubbing);
  window.addEventListener('blur', () => {
    clearCanvasPointers();
    endScrubbing();
  });

  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinchDist = null;
    if (pointers.size === 0) isDragging = false;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (isScrubbing) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      isDragging = true;
    } else if (pointers.size === 2) {
      const pts = [...pointers.values()];
      lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    if (isScrubbing || (e.pointerType === 'mouse' && (e.buttons & 1) === 0)) {
      endPointer(e);
      return;
    }
    const prev = pointers.get(e.pointerId);
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 1 && isDragging) {
      camera.orbitBy(dx, dy);
    } else if (pointers.size === 2) {
      const pts = [...pointers.values()];
      const d = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (lastPinchDist && d > 1) {
        camera.zoomBy(Math.log(lastPinchDist / d) * 1.15);
      }
      lastPinchDist = d;
    }
  });

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('lostpointercapture', endPointer);

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const clamped = Math.max(-180, Math.min(180, e.deltaY));
      camera.zoomBy(clamped * 0.0024);
      if (camera.targetLogDist < Math.log(0.18)) {
        targetTier = 'nursery';
      } else if (camera.targetLogDist < Math.log(6.5)) {
        targetTier = 'galaxy';
      } else {
        targetTier = 'cosmic';
      }
      updateScaleButtonUI();
    },
    { passive: false }
  );

  // Double-click canvas to step cleanly across scale tiers
  canvas.addEventListener('dblclick', () => {
    if (camera.zoomTier === 'cosmic') {
      selectAndZoomGalaxy(activeGalaxy);
    } else if (camera.zoomTier === 'galaxy') {
      selectAndZoomNursery(activeNursery);
    } else {
      selectAndZoomGalaxy(activeGalaxy);
    }
  });

  // Minimal keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if ((e.key === 'm' || e.key === 'M') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      toggleAudio();
      return;
    }
    if (e.target === slider) return;
    if (e.code === 'Space') {
      if (
        (wavelengthToolbar && wavelengthToolbar.contains(e.target)) ||
        (scalePillGroup && scalePillGroup.contains(e.target))
      ) {
        return;
      }
      e.preventDefault();
      if (!playing && u >= 0.998) u = 0;
      playing = !playing;
      syncPlayUI();
    } else if (e.metaKey || e.ctrlKey || e.altKey) {
      return;
    } else if (e.key === 'w' || e.key === 'W') {
      const len = WAVELENGTH_BANDS.length;
      const next = e.shiftKey
        ? (activeBandIdx - 1 + len) % len
        : (activeBandIdx + 1) % len;
      setWavelengthBand(next);
    } else if (e.key >= '1' && e.key <= '4') {
      const idx = Number(e.key) - 1;
      if (idx < WAVELENGTH_BANDS.length) {
        setWavelengthBand(idx);
      }
    } else if (e.key === 'g' || e.key === 'G') {
      selectAndZoomGalaxy(activeGalaxy);
    } else if (e.key === 'n' || e.key === 'N') {
      selectAndZoomNursery(activeNursery);
    } else if (e.key === 'Escape') {
      if (camera.zoomTier === 'nursery' || targetTier === 'nursery') {
        selectAndZoomGalaxy(activeGalaxy);
      } else if (camera.zoomTier === 'galaxy' || targetTier === 'galaxy') {
        zoomToCosmicWeb();
      }
    }
  });

  function handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / Math.max(1, h);
    renderer.resize(w, h);
  }
  window.addEventListener('resize', handleResize);
  handleResize();

  syncPlayUI();
  syncSliderFromState();
  updateScaleButtonUI();
  setWavelengthBand(0, { track: false });

  // Reusable audio parameter payload & previous frame trackers (zero per-frame allocations)
  let prevLogDist = camera.logDist;
  let prevYaw = camera.yaw;
  let prevU = u;
  const audioParams = {
    u: 0,
    tGyr: 0,
    a: 0,
    aVis: 0,
    z: 0,
    webGrowth: 0,
    tCmbK: 0,
    sfr: 0,
    logDist: 0,
    zoomFactor: 0,
    nurseryZoomFactor: 0,
    zoomVelocity: 0,
    yawVelocity: 0,
    scrubVelocity: 0,
    bandWeights,
    agnStrength: 0,
    starFormation: 0,
    tCollapse: 0,
    tIgnite: 0,
    tGaps: 0,
    tMature: 0,
    playing: false,
    isScrubbing: false,
    reducedMotion: prefersReducedMotion,
  };

  // Animation loop with visibility pausing
  function frame(nowMs) {
    requestAnimationFrame(frame);
    if (document.hidden) {
      lastFrameMs = nowMs;
      return;
    }

    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;
    elapsedSec += dt;

    if (playing && !isScrubbing) {
      const rate = BASE_TIMELINE_RATE * SPEEDS[speedIdx];
      u += rate * dt;
      if (u >= 1.0) {
        u = 1.0;
        playing = false;
        syncPlayUI();
      }
      syncSliderFromState();
    }

    if (switchTransitionSec > 0) {
      switchTransitionSec = Math.max(0, switchTransitionSec - dt);
    }

    // Exponentially damp wavelength band weights and re-normalize to sum = 1.0
    const bandDamp = prefersReducedMotion ? 1.0 : 1.0 - Math.exp(-dt * 7.5);
    let weightSum = 0;
    for (let i = 0; i < bandWeights.length; i++) {
      bandWeights[i] += (targetBandWeights[i] - bandWeights[i]) * bandDamp;
      weightSum += bandWeights[i];
    }
    if (weightSum > 1e-6) {
      const invSum = 1.0 / weightSum;
      for (let i = 0; i < bandWeights.length; i++) {
        bandWeights[i] *= invSum;
      }
    } else {
      bandWeights.fill(0);
      bandWeights[activeBandIdx] = 1.0;
    }

    const state = getCosmologyState(u);

    // Track active galaxy or star nursery target smoothly across Cosmic Web -> Galaxy -> AU scales,
    // co-moving camera.target instantaneously with cosmic/galactic motion whenever u changes.
    const wNur =
      targetTier === 'nursery'
        ? 1.0
        : camera.nurseryZoomFactor > 0.02
          ? smoothstep(0.02, 0.45, camera.nurseryZoomFactor)
          : 0.0;
    const wGal =
      targetTier === 'nursery' ||
      targetTier === 'galaxy' ||
      camera.nurseryZoomFactor > 0.02 ||
      camera.zoomFactor > 0.14
        ? 1.0
        : 0.0;

    if (
      prevCosmoState !== null &&
      prevTrackedGalaxy === activeGalaxy &&
      prevTrackedNursery === activeNursery &&
      state.u !== prevCosmoState.u &&
      (prevWGal > 0 || prevWNur > 0)
    ) {
      evalTrackedTarget(
        prevCosmoState,
        activeGalaxy,
        activeNursery,
        prevWGal,
        prevWNur,
        tmpPrevAnchor
      );
      evalTrackedTarget(
        state,
        activeGalaxy,
        activeNursery,
        prevWGal,
        prevWNur,
        tmpCurrAnchor
      );
      const coMoveScale = 1.0 - Math.max(0, Math.min(1, switchTransitionSec / 0.95));
      const dx = (tmpCurrAnchor[0] - tmpPrevAnchor[0]) * coMoveScale;
      const dy = (tmpCurrAnchor[1] - tmpPrevAnchor[1]) * coMoveScale;
      const dz = (tmpCurrAnchor[2] - tmpPrevAnchor[2]) * coMoveScale;
      if (typeof camera.shiftTarget === 'function') {
        camera.shiftTarget(dx, dy, dz);
      } else {
        camera.target[0] += dx;
        camera.target[1] += dy;
        camera.target[2] += dz;
      }
    }

    evalTrackedTarget(state, activeGalaxy, activeNursery, wGal, wNur, tmpGoal);
    camera.setGoalTarget(tmpGoal);

    // Subtle cinematic orbit drift unless user is dragging, scrubbing, or prefers reduced motion
    const autoDrift =
      !isDragging && !isScrubbing && !prefersReducedMotion
        ? camera.zoomTier === 'nursery'
          ? 0.028
          : camera.zoomFactor > 0.45
            ? 0.045
            : 0.022
        : 0;

    // Snap target dead-center when scrubbing/jumping so timeline changes never lag behind co-moving anchors
    const targetSnapBlend =
      (camera.nurseryZoomFactor > 0.35 &&
        (switchTransitionSec <= 0 || isScrubbing || snapNextFrame)) ||
      (switchTransitionSec <= 0 &&
        (isScrubbing || snapNextFrame) &&
        Math.abs(wGal - prevWGal) < 1e-6 &&
        Math.abs(wNur - prevWNur) < 1e-6 &&
        (wGal > 0 || wNur > 0))
        ? 1.0
        : null;
    snapNextFrame = false;
    prevCosmoState = state;
    prevTrackedGalaxy = activeGalaxy;
    prevTrackedNursery = activeNursery;
    prevWGal = wGal;
    prevWNur = wNur;
    camera.update(dt, autoDrift, targetSnapBlend);

    updateScaleButtonUI();
    updateHUD(state);
    updateGalaxyMarkers(state);
    updateNurseryMarkers(state);
    const animSec = prefersReducedMotion ? 0 : elapsedSec;
    const postParams = evalPostProcessParams(
      bandWeights,
      camera.zoomFactor,
      camera.nurseryZoomFactor
    );

    const zoomVelocity = Math.max(-8, Math.min(8, (camera.logDist - prevLogDist) / dt));
    const yawVelocity = Math.max(-4, Math.min(4, (camera.yaw - prevYaw) / dt));
    const scrubVelocity = Math.max(-4, Math.min(4, (u - prevU) / dt));
    prevLogDist = camera.logDist;
    prevYaw = camera.yaw;
    prevU = u;

    audioParams.u = state.u;
    audioParams.tGyr = state.tGyr;
    audioParams.a = state.a;
    audioParams.aVis = state.aVis;
    audioParams.z = state.z;
    audioParams.webGrowth = state.webGrowth;
    audioParams.tCmbK = state.tCmbK;
    audioParams.sfr = state.sfr;
    audioParams.logDist = camera.logDist;
    audioParams.zoomFactor = camera.zoomFactor;
    audioParams.nurseryZoomFactor = camera.nurseryZoomFactor;
    audioParams.zoomVelocity = zoomVelocity;
    audioParams.yawVelocity = yawVelocity;
    audioParams.scrubVelocity = scrubVelocity;
    audioParams.bandWeights = bandWeights;
    audioParams.agnStrength = activeGalaxy.agnStrength;
    audioParams.starFormation = activeGalaxy.starFormation;
    audioParams.tCollapse = activeNursery.tCollapse;
    audioParams.tIgnite = activeNursery.tIgnite;
    audioParams.tGaps = activeNursery.tGaps;
    audioParams.tMature = activeNursery.tMature;
    audioParams.playing = playing;
    audioParams.isScrubbing = isScrubbing;
    audioParams.reducedMotion = prefersReducedMotion;
    audio.update(audioParams, dt);

    renderer.render(camera, state, activeGalaxy, activeNursery, animSec, bandWeights, postParams);
  }

  requestAnimationFrame(frame);
}

init();
