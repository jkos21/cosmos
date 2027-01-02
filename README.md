# Cosmos — Multi-Scale Universe Evolution Simulator

Zero-dependency **WebGL2** interactive universe evolution simulator spanning **13.8 billion years** — from primordial Big Bang plasma through the Cosmic Web, individual galaxies, and a collapsing solar nursery forming a 7-planet system.

**Live Demo:** [https://cosmos.kosterman.com](https://cosmos.kosterman.com)

![Cosmos interactive WebGL2 simulation showing the Cosmic Web epoch with telemetry HUD, wavelength filter, and timeline scrubber](./docs/preview.png)

## Highlights

- **Zero dependencies, zero build step** — Pure vanilla ES Modules, GLSL ES 3.00 (`#version 300 es`), WebGL2, and procedural Web Audio.
- **Exact flat ΛCDM cosmology** — Planck 2018 parameters (`Ωm = 0.315`, `ΩΛ = 0.685`, `Ωr = 9.2e-5`, `H₀ = 67.4 km/s/Mpc`) driving cosmic age, redshift, CMB temperature, linear growth factor `D(a)`, and star formation history.
- **Three seamless logarithmic zoom tiers (`Mpc` → `kpc` → `pc` → `AU`)**
  1. **Cosmic Web (`Mpc`)** — Primordial quark–photon plasma, BAO acoustic ripples, CMB decoupling surface, dark matter filaments, and clickable featured galaxies.
  2. **Single Galaxy (`kpc`)** — Procedural spiral morphology, LOD star/dust populations, Hα nebulae, AGN jets, and NFW dark matter halo.
  3. **Solar Nursery (`pc` → `AU`)** — Clickable spiral-arm H II molecular clouds collapsing into a G-type protostar with bipolar Herbig–Haro jets, concentric dust gaps, and a mature 7-planet system.
- **Four GPU-blended spectral bands** — Switch seamlessly between **Optical**, **Infrared**, **X-Ray / Radio**, and **Dark Matter** across every zoom tier.
- **HDR rendering pipeline** — `RGBA16F` floating-point framebuffers (`RGBA8` fallback), 4-octave separable HDR bloom pyramid, and ACES filmic tone mapping.
- **Zero-asset procedural Web Audio** — Continuous, click-free soundscape translating BAO plasma acoustics, Pop III ignition, Cosmic Noon quasar activity, Herbig–Haro jets, spectral bands, and logarithmic zoom/scrub velocity.

## Controls & Shortcuts

| Action | Control |
| :--- | :--- |
| Orbit camera | Drag (pointer / touch) |
| Continuous logarithmic zoom | Mouse wheel or two-finger pinch |
| Step between zoom tiers | Double-click canvas, scale pills, or `G` (Galaxy) / `N` (Nursery) / `Esc` (zoom out) |
| Jump to specific galaxy or nursery | Click projected reticle markers in-scene |
| Scrub cosmic timeline (`10⁻³² s` → `13.8 Gyr`) | Drag bottom timeline slider or click epoch ticks |
| Play / Pause | `Space` or Play button |
| Playback speed (`0.5×` / `1×` / `2×`) | Speed pill button |
| Switch wavelength band | `W` / `Shift+W`, keys `1`–`4`, or top-right band toolbar |
| Toggle procedural soundscape | `M` or audio button |

## Local Development & Verification

Requires **Python 3** (local static server) and **Node.js 22+** (verification script). No `npm install` needed.

```bash
# Start local zero-cache dev server (port 8123 on main, auto-picks 8124+ in worktrees)
npm start

# Run zero-dependency smoke checks (assets, strict CSP, DOM IDs, JS syntax, GLSL lint, physics & audio invariants)
npm test
```

Open `http://127.0.0.1:8123/` in any WebGL2-capable browser.

## Architecture

| Path | Responsibility |
| :--- | :--- |
| `index.html`, `styles.css`, `favicon.svg` | Edge-to-edge DOM shell, glass HUD, accessibility controls, and self-hosted SVG icon. |
| `src/main.js` | Bootstrap, pointer/keyboard handlers, animation loop, projected markers, and HUD updates. |
| `src/cosmology.js` | Flat ΛCDM integrator, piecewise monotonic timeline mapping, epoch metadata, and wavelength bands. |
| `src/camera.js` | Orbit/pan/logarithmic zoom camera with Float64 anchor tracking for jitter-free deep zoom. |
| `src/cosmic-web.js` | Deterministic cosmic web particles, filaments, and featured galaxy anchors. |
| `src/galaxy-sim.js` | Single-galaxy stellar/dust populations, LOD buffers, AGN jets, and NFW dark matter halo. |
| `src/nursery-sim.js` | Spiral-arm star nurseries, protoplanetary disk, dust gaps, and 7-planet orbital system. |
| `src/audio.js` | Zero-asset procedural Web Audio synthesizer and deterministic parameter mapping. |
| `src/renderer.js` | WebGL2 context, VAOs/VBOs, HDR bloom pyramid, and multi-tier draw passes. |
| `src/shaders.js` | GLSL ES 3.00 (`#version 300 es`) vertex and fragment shaders. |
| `scripts/dev-server.py`, `scripts/verify.mjs` | Worktree-aware local HTTP server and zero-dependency smoke verification suite. |

## Security & Privacy

`cosmos` is **100% static client-side** with zero external API calls, analytics, fonts, or cookies — designed to run cleanly under a strict `default-src 'self'` Content Security Policy.

## Agentic Development & Verification Note

**Cosmos** is built through **human-directed agentic software engineering**:

- **Planner/Executor Orchestration:** Frontier planning models pair with fast execution agents under human product direction, visual/interactive review, and repository-level governance ([`AGENTS.md`](./AGENTS.md) and [`ROADMAP.md`](./ROADMAP.md)).
- **Spec- & Contract-First Isolation:** VBO attribute strides, GLSL `#version 300 es` shader uniforms, exported module signatures, and DOM IDs are locked upfront across vanilla ES modules so multi-tier rendering, cosmology, and procedural Web Audio tracks can evolve safely inside isolated Git worktrees.
- **Automated Verification & Hygiene Gates:** Every change runs through the zero-dependency `scripts/verify.mjs` suite (validating strict CSP compliance, DOM ID contracts, JS syntax, GLSL structural lint, monotonic $\Lambda\text{CDM}$ cosmology, finite simulation/audio buffers, and feature-ping invariants) alongside headless WebGL2 browser verification.

> **Domain Expertise & Verification Note:** I am not an expert in either mathematics or physics, and the cosmological, astrophysical, and procedural formulas, integrators, and algorithms shown or used in this project have not been independently verified by domain experts. Treat these simulations and equations as interactive educational explorations rather than authoritative scientific or engineering references.

See [Architecture & Engineering Notes](https://kosterman.com/architecture.html) for the portfolio-wide cloud, security, and agentic engineering blueprint.

## License

MIT License — see [LICENSE](LICENSE). © 2026 James Kosterman.
