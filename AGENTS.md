# Cosmos — Agent Instructions

## 1. Architecture & Roadmap Pillars
Zero-dependency vanilla ES modules + WebGL2 universe evolution simulator, aligned with [ROADMAP.md](./ROADMAP.md):
- **GPU-first determinism**: Compute particle evolution, morphology, and effects in stateless WebGL2 shaders at 60+ FPS with zero dependencies.
- **Astrophysical fidelity**: Ground scales, colors, rotation directions, and phase transitions in ΛCDM cosmology, stellar evolution, and galactic dynamics.
- **Minimal interface**: Edge-to-edge canvas with high-signal controls and clickable in-scene anchors only.
- **Local commands**:
  - `npm start` runs `python3 scripts/dev-server.py` (port `8123` on root checkout, auto-selecting `8124+` in linked git worktrees).
  - `npm test` runs `node scripts/verify.mjs` (zero-dependency static asset/CSP gate, DOM ID contract check, JS syntax check, GLSL structural lint, and deterministic physics/audio invariants).

## 2. Module Ownership & Parallel WebGL2 Contracts

| Files | Responsibility |
| :--- | :--- |
| `index.html`, `styles.css`, `favicon.svg` | DOM shell, HUD layout, controls, projected markers, accessibility, and app icon. |
| `src/main.js` | App bootstrap, UI event wiring, animation loop, HUD/marker DOM updates. |
| `src/cosmology.js` | Flat ΛCDM integrator, timeline mapping (`0..1000` slider ↔ cosmic age / redshift / temperature / epochs), wavelength bands, and scale helpers. |
| `src/camera.js` | Orbit/pan/logarithmic zoom camera, Float64 anchor tracking, and view/projection matrices. |
| `src/cosmic-web.js` | Procedural cosmic web particle, filament, and galaxy anchor generation. |
| `src/galaxy-sim.js` | Procedural single-galaxy particle, LOD, AGN jet, NFW dark matter halo, and morphology attribute generation. |
| `src/nursery-sim.js` | Procedural star-nursery molecular cloud, protoplanetary accretion disk, bipolar Herbig–Haro jet, and 7-planet formation data. |
| `src/audio.js` | Zero-asset procedural Web Audio synthesizer mapped to cosmic state, zoom tier, wavelength band, and camera motion. |
| `src/renderer.js` | WebGL2 context, VAO/VBO management, HDR RGBA16F post-processing FBOs, uniform binding, and draw passes. |
| `src/shaders.js` | WebGL2 GLSL `#version 300 es` vertex and fragment shaders. |
| `scripts/dev-server.py`, `scripts/verify.mjs` | Local worktree-aware HTTP dev server and zero-dependency smoke/contract verification script. |

- **Inline vs. Parallel Work**: Coupled 2–3 file shader/renderer edits may run inline; for multi-track features or roadmap milestones, partition edits strictly along the module table above.
- **GLSL / VBO Contract Locking**: Lock exported signatures, VBO attribute layouts/strides, GLSL `#version 300 es` uniform names/types, and DOM IDs before parallel dispatch. Sequence overlapping edits to `src/shaders.js` or `src/renderer.js` rather than editing them concurrently across worktrees.
- **Strict Zero-API Static CSP**: Keep all assets, modules, fonts, and icons self-hosted with zero external `http://` or `https://` runtime requests.
- **Ports & Browser Verification**: Serve `main` on `8123` and `.worktrees/<slug>` branches on `8124+` (`npm start`). Verify `npm test`, zero WebGL2 shader compile/link errors, zero console errors, smooth timeline scrubbing, and zoom transitions before completion.

## 3. Deployment & Secrets Policy
- Pushes to `main` run `.github/workflows/deploy.yml`, which executes `npm test` and performs a keyless OIDC static deploy.
- Deploy configuration lives strictly in GitHub Actions secrets.
- **Never commit AWS account IDs, role ARNs, bucket names or prefixes, CloudFront distribution IDs, response-header policy names or IDs, or Route 53 zone IDs** in repository files, commit messages, or PR text. Infrastructure definitions live in a private repository.
- **Do not rename or transfer this repository** — the OIDC trust policy is pinned to the current repository.
