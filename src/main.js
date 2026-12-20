/**
 * Application orchestrator for the interactive universe evolution simulator.
 */

import {
  TIME_KNOTS,
  getCosmologyState,
  formatCosmicTime,
  formatRedshift,
  formatTemperature,
} from './cosmology.js';
import { generateCosmicWeb, getGalaxyWorldPosition } from './cosmic-web.js';
import { generateGalaxySystem, generateGalaxyLOD } from './galaxy-sim.js';
import { OrbitZoomCamera } from './camera.js';
import { UniverseRenderer } from './renderer.js';

const BASE_TIMELINE_RATE = 1.0 / 38.0; // Full Big Bang -> Today traversal in ~38s at 1×
const SPEEDS = [0.5, 1, 2];

const PAUSE_ICON = `
  <rect x="5" y="4" width="3.5" height="12" rx="1" />
  <rect x="11.5" y="4" width="3.5" height="12" rx="1" />
`;
const PLAY_ICON = `
  <path d="M6.5 4.2a.75.75 0 0 1 1.13-.65l9 5.8a.75.75 0 0 1 0 1.3l-9 5.8A.75.75 0 0 1 6.5 15.8V4.2Z" />
`;

const SPIRAL_ICON = `
  <circle cx="10" cy="10" r="2.2" fill="currentColor" />
  <path d="M10 4.2c3.2 0 5.8 2.6 5.8 5.8 0 1.8-.8 3.4-2.1 4.5M10 15.8c-3.2 0-5.8-2.6-5.8-5.8 0-1.8.8-3.4 2.1-4.5"
        stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
`;
const WEB_ICON = `
  <circle cx="5" cy="6" r="1.7" fill="currentColor" />
  <circle cx="15" cy="5.5" r="1.7" fill="currentColor" />
  <circle cx="10.5" cy="14.5" r="2" fill="currentColor" />
  <path d="M5 6l10-.5M5 6l5.5 8.5M15 5.5l-4.5 9" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" />
`;

function pickNiceScaleBar(distanceWorld, aVis, cssHeight, fovRad) {
  // 1 comoving world unit ≈ 1 Mpc at aVis = 1 (and ~26 kpc for active galaxy display radius ≈ 0.56)
  // Scale cleanly from Mpc down to kpc as camera zooms into single-galaxy regime.
  const worldHeight = 2 * distanceWorld * Math.tan(fovRad * 0.5);
  const pxPerWorld = cssHeight / Math.max(1e-5, worldHeight);

  // Smooth transition from cosmological Mpc scale into galactic kpc scale (1 world unit ≈ 42 kpc inside galaxy)
  const inGalaxy = distanceWorld < 5.0;
  const targetPx = 76;

  if (inGalaxy) {
    const kpcPerWorld = 42.0; // galaxy radius ~0.56 units -> ~23.5 kpc radius (47 kpc diameter)
    const rawKpc = (targetPx / pxPerWorld) * kpcPerWorld;
    const steps = [1, 2, 5, 10, 20, 50, 100, 200];
    let best = steps[0];
    for (const s of steps) {
      if (Math.abs(Math.log(s / rawKpc)) < Math.abs(Math.log(best / rawKpc))) best = s;
    }
    const barPx = Math.max(38, Math.min(120, ((best / kpcPerWorld) * pxPerWorld)));
    return { label: `${best} kpc`, widthPx: barPx };
  }

  const mpcPerWorld = 1.0 / Math.max(0.08, aVis * 0.45 + 0.55);
  const rawMpc = (targetPx / pxPerWorld) * mpcPerWorld;
  const steps = [0.5, 1, 2, 5, 10, 20, 50, 100];
  let best = steps[0];
  for (const s of steps) {
    if (Math.abs(Math.log(s / rawMpc)) < Math.abs(Math.log(best / rawMpc))) best = s;
  }
  const barPx = Math.max(38, Math.min(120, ((best / mpcPerWorld) * pxPerWorld)));
  return { label: `${best < 1 ? best.toFixed(1) : best} Mpc`, widthPx: barPx };
}

function init() {
  const canvas = document.getElementById('sim-canvas');
  const fallback = document.getElementById('webgl-fallback');
  const timeDisplay = document.getElementById('time-display');
  const epochNameEl = document.getElementById('epoch-name');
  const redshiftEl = document.getElementById('redshift-display');
  const tempEl = document.getElementById('temp-display');
  const captionEl = document.getElementById('epoch-caption');
  const zoomToggle = document.getElementById('zoom-toggle');
  const zoomToggleLabel = document.getElementById('zoom-toggle-label');
  const scaleLabelEl = document.getElementById('scale-bar-label');
  const scaleLineEl = document.getElementById('scale-bar-line');
  const galaxyLabelEl = document.getElementById('galaxy-label');
  const playToggle = document.getElementById('play-toggle');
  const playIcon = document.getElementById('play-icon');
  const speedToggle = document.getElementById('speed-toggle');
  const slider = document.getElementById('timeline-slider');
  const ticksContainer = document.getElementById('timeline-ticks');
  const markersContainer = document.getElementById('galaxy-markers');

  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Generate procedural 3D spectral cosmic web and single-galaxy particle systems
  const cosmicData = generateCosmicWeb(20261219);
  const galaxyData = generateGalaxySystem();
  const lodData = generateGalaxyLOD();

  let renderer;
  try {
    renderer = new UniverseRenderer(canvas, cosmicData, galaxyData, lodData);
  } catch (err) {
    console.error(err);
    fallback.hidden = false;
    return;
  }

  const camera = new OrbitZoomCamera();
  let activeGalaxy = cosmicData.featuredGalaxies[0];

  // Simulation state
  let u = prefersReducedMotion ? 0.65 : 0.0;
  let playing = !prefersReducedMotion;
  let speedIdx = 1; // 1×
  let elapsedSec = 0;
  let isZoomedIn = false;
  let isDragging = false;
  let isScrubbing = false;
  let lastFrameMs = performance.now();
  let lastZoomModeUi = null;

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

  function selectAndZoomGalaxy(galaxy) {
    activeGalaxy = galaxy;
    isZoomedIn = true;
    camera.focusGalaxy(0.54);
    for (const m of markerNodes) {
      m.btn.classList.toggle('is-selected', m.galaxy.id === galaxy.id);
    }
    updateScaleButtonUI();
  }

  function zoomToCosmicWeb() {
    isZoomedIn = false;
    camera.zoomOutToWeb();
    updateScaleButtonUI();
  }

  function updateScaleButtonUI() {
    const showWebBtn = camera.zoomFactor > 0.48 || isZoomedIn;
    if (lastZoomModeUi === showWebBtn) return;
    lastZoomModeUi = showWebBtn;
    const svg = zoomToggle.querySelector('.pill-icon');
    if (showWebBtn) {
      svg.innerHTML = WEB_ICON;
      zoomToggleLabel.textContent = 'Cosmic Web';
    } else {
      svg.innerHTML = SPIRAL_ICON;
      zoomToggleLabel.textContent = 'Zoom to Galaxy';
    }
  }

  function syncPlayUI() {
    playIcon.innerHTML = playing ? PAUSE_ICON : PLAY_ICON;
    playToggle.setAttribute('aria-label', playing ? 'Pause simulation' : 'Play simulation');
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

    const zoomed = camera.zoomFactor > 0.45;
    captionEl.textContent = zoomed ? state.epoch.galaxyCaption : state.epoch.cosmicCaption;

    if (zoomed) {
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

  // Controls event handlers
  zoomToggle.addEventListener('click', () => {
    if (camera.zoomFactor > 0.48 || isZoomedIn) {
      zoomToCosmicWeb();
    } else {
      selectAndZoomGalaxy(activeGalaxy);
    }
  });

  playToggle.addEventListener('click', () => {
    if (!playing && u >= 0.998) {
      u = 0;
    }
    playing = !playing;
    syncPlayUI();
  });

  speedToggle.addEventListener('click', () => {
    speedIdx = (speedIdx + 1) % SPEEDS.length;
    const s = SPEEDS[speedIdx];
    speedToggle.textContent = `${s}×`;
    speedToggle.setAttribute('aria-label', `Playback speed ${s}x. Click to change.`);
  });

  slider.addEventListener('input', () => {
    isScrubbing = true;
    u = Math.max(0, Math.min(1, Number(slider.value) / 1000));
    slider.style.setProperty('--control-value', slider.value);
    updateHUD(getCosmologyState(u));
  });

  slider.addEventListener('change', () => {
    isScrubbing = false;
  });

  // Pointer orbit & two-finger pinch zoom
  const pointers = new Map();
  let lastPinchDist = null;

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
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

  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinchDist = null;
    if (pointers.size === 0) isDragging = false;
  }

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const clamped = Math.max(-180, Math.min(180, e.deltaY));
      camera.zoomBy(clamped * 0.0024);
      isZoomedIn = camera.targetLogDist < Math.log(5.5);
      updateScaleButtonUI();
    },
    { passive: false }
  );

  // Double-click canvas to toggle galaxy zoom
  canvas.addEventListener('dblclick', () => {
    if (camera.zoomFactor > 0.48) zoomToCosmicWeb();
    else selectAndZoomGalaxy(activeGalaxy);
  });

  // Minimal keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target === slider) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (!playing && u >= 0.998) u = 0;
      playing = !playing;
      syncPlayUI();
    } else if (e.key === 'g' || e.key === 'G') {
      if (camera.zoomFactor > 0.48 || isZoomedIn) zoomToCosmicWeb();
      else selectAndZoomGalaxy(activeGalaxy);
    } else if (e.key === 'Escape' && (camera.zoomFactor > 0.35 || isZoomedIn)) {
      zoomToCosmicWeb();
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

    const state = getCosmologyState(u);

    // Track active galaxy's cosmic position smoothly while zoomed in
    if (camera.zoomFactor > 0.14 || isZoomedIn) {
      const gPos = getGalaxyWorldPosition(activeGalaxy, state.aVis, state.webGrowth);
      camera.setGoalTarget(gPos);
    } else {
      camera.setGoalTarget([0, 0, 0]);
    }

    // Subtle cinematic orbit drift unless user is dragging or prefers reduced motion
    const autoDrift =
      !isDragging && !prefersReducedMotion
        ? camera.zoomFactor > 0.45
          ? 0.045
          : 0.022
        : 0;
    camera.update(dt, autoDrift);

    updateScaleButtonUI();
    updateHUD(state);
    updateGalaxyMarkers(state);
    renderer.render(camera, state, activeGalaxy, elapsedSec);
  }

  requestAnimationFrame(frame);
}

init();
