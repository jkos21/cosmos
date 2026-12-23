# Cosmos Simulator (`space-demo`) — Roadmap

> **Live Target:** `https://space.kosterman.com` (static edge hosting via AWS S3 + CloudFront + ACM + Route 53).
> **Architecture & Contracts:** See [`AGENTS.md`](./AGENTS.md) for module ownership, GLSL/VBO contract locking, and local verification commands.

## Guiding Principles
- **GPU-first determinism**: Keep particle evolution, morphology, and effects evaluated in stateless WebGL2 shaders so scrubbing anywhere along the timeline stays instant and smooth at 60+ FPS with zero dependencies.
- **Astrophysical fidelity**: Ground scales, colors, rotation directions, and phase transitions in real ΛCDM cosmology, stellar evolution, and galactic dynamics, balanced for visual clarity.
- **Minimal interface**: Keep the canvas edge-to-edge and add only high-signal controls (scale toggles, spectral bands, concise telemetry, and clickable in-scene anchors) without sidebars or clutter.

---

## Phase 0: Repo Hygiene, Static CI & Public Launch

- [x] **0.1 Working Tree & History Hygiene**
  - Reconciled `AGENTS.md`, `.gitignore`, and `ROADMAP.md` for public release and scrubbed local filesystem paths and internal references from git history.
  - Verified full git history with `gitleaks` (zero leaks) and confirmed strict self-hosted `default-src 'self'` CSP compatibility.
- [x] **0.2 Zero-Build Smoke Verification, MIT License & Documentation**
  - Added zero-dependency smoke verification (`npm test` → `scripts/verify.mjs`) covering static asset/CSP gates, DOM ID contracts, JS syntax checks, GLSL `#version 300 es` lint, and deterministic physics/buffer/audio invariants.
  - Added root `LICENSE` (`MIT`), `favicon.svg`, `README.md`, captured WebGL2 preview screenshot (`docs/preview.png`), `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`, and `.github/dependabot.yml`.
- [ ] **0.3 AWS Edge Cutover & Public Visibility Flip**
  - Populate GitHub Actions secrets (`AWS_DEPLOY_ROLE_ARN`, `AWS_S3_BUCKET`, `AWS_CLOUDFRONT_DISTRIBUTION_ID`) once the shared `kosterman.com` static edge foundation is live.
  - Verify `https://space.kosterman.com` renders cleanly with expected security headers and cache behavior, then flip repository visibility from `PRIVATE` to `PUBLIC` and enable native GitHub Secret Scanning & Push Protection.

---

## Completed Simulation Milestones

- [x] **Multi-Scale Cosmic Web → Single Galaxy Zoom (`Mpc` → `kpc`)**
  - Exact flat ΛCDM integrator (Planck 2018 parameters), Big Bang plasma / CMB background, cosmic web filaments, clickable featured galaxies, HDR RGBA16F bloom pyramid, and ACES filmic composite pass.
- [x] **Third Zoom Tier: Star Nursery → Solar System Formation (`kpc` → `pc` → `AU`)**
  - Clickable star-nursery reticles anchored to spiral arms, Float64 camera-relative logarithmic zoom, turbulent molecular cloud collapse, rotating protoplanetary disk, bipolar Herbig–Haro jets, concentric dust gaps, and a mature 7-planet system.
- [x] **Multi-Wavelength Telescope Filter (`Optical` · `Infrared` · `X-Ray / Radio` · `Dark Matter`)**
  - GPU-blended spectral-band toolbar (`W` or `1–4`) transforming dust transparency, embedded protostars, superheated ICM/AGN jets, and NFW dark matter scaffolding across all three zoom tiers.
- [x] **Physics-Driven Procedural Web Audio Soundscape**
  - Zero-asset Web Audio synthesizer (`M`) translating BAO plasma acoustics, Pop III ignition, Cosmic Noon quasar intensity, Herbig–Haro jets, spectral bands, and logarithmic zoom/scrub velocity into smooth spatial soundscapes.

---

## Next Up & Future Milestones

### 1. Guided Camera Tour Mode
- Optional one-click passive flight sweeping continuously from primordial Big Bang plasma through the Cosmic Web, into a trailing spiral arm, and down into a forming solar system with synchronized spectral-band transitions and procedural soundscape cues.

### 2. Far-Future Timeline & Milky Way–Andromeda Merger (`13.8 Gyr` → `30+ Gyr`)
- Extend the timeline scrubber past *Present Day* into dark-energy-accelerated expansion sweeping distant galaxy clusters beyond the visible horizon.
- Add an interactive binary spiral collision inside the galaxy zoom tier with GPU-evaluated sweeping tidal tails, merger-driven starburst bridge, dual-AGN flare, and dynamical relaxation into a golden elliptical galaxy.

### 3. Relativistic Gravitational Lensing & Central SMBH / Quasar Core Zoom
- Add screen-space gravitational lensing distortion around dense galaxy-cluster cores, bending background light into Einstein rings and arcs.
- Add a deep zoom target at the heart of the active galaxy revealing the central supermassive black hole's photon ring, warped glowing accretion disk, and relativistic polar jets waxing from a blazing Cosmic Noon quasar (`3.5 Gyr`) to a quiet modern nucleus (`13.8 Gyr`).
