# Cosmos Simulator (`space-demo`) — Roadmap

> **Visibility Track:** Currently `PRIVATE` $\rightarrow$ Promote to **`PUBLIC`** once Phase 0 & Public Launch tasks below complete.
> **Target Domain:** `https://space.kosterman.com` via AWS S3 + CloudFront + ACM + Route 53.
> **Org Governance:** Follow organization public hosting standards and module/shader ownership rules in [`AGENTS.md`](./AGENTS.md).

## Guiding Principles
- **GPU-first determinism**: Keep particle evolution, morphology, and effects evaluated in stateless WebGL2 shaders so scrubbing anywhere along the timeline stays instant and smooth at 60+ FPS with zero dependencies.
- **Astrophysical fidelity**: Ground scales, colors, rotation directions, and phase transitions in real $\Lambda$CDM cosmology, stellar evolution, and galactic dynamics, balanced for visual clarity.
- **Minimal interface**: Keep the canvas edge-to-edge and add only high-signal controls (scale toggles, concise telemetry, and clickable in-scene anchors) without sidebars or clutter.

---

## Phase 0: Repo Hygiene, AWS Hosting & Public Launch (`space.kosterman.com`)

Execute these operational readiness tasks before (or alongside) the next simulation feature milestone:

- [ ] **0.1 Working Tree & Hygiene Audit**
  - Review and reconcile uncommitted edits in `AGENTS.md` (`git diff AGENTS.md`), ensure `.gitignore` covers `.DS_Store`, `.worktrees/`, and local artifacts, and run `gitleaks detect --source . -v` across git history.
  - Note: Local prototype `universe-simulator` is being retired per workspace archive notes; confirm no unique presets/docs from it are needed before it is archived.
- [ ] **0.2 Zero-Build Static Packaging & Smoke CI**
  - Because `space-demo` uses zero-dependency native ES Modules + GLSL `#version 300 es`, add a lightweight verification script (syntax/import check + static asset manifest check, or headless WebGL/shader lint) wired into `.github/workflows/ci.yml`.
  - Add root `LICENSE` (`MIT`) and enrich `README.md` with controls, astrophysical epoch overview, screenshot/GIF, and live `https://space.kosterman.com` link.
- [ ] **0.3 Keyless AWS OIDC Deploy & Public Promotion**
  - Add `.github/workflows/deploy.yml` syncing static web files (`index.html`, `styles.css`, `src/**`, excluding `scripts/`, `.agents/`, `AGENTS.md`, `ROADMAP.md`) to the S3 static origin (`/space-demo/`) with strict `default-src 'self'` CloudFront CSP headers and `/index.html` invalidation.
  - Flip repository to `PUBLIC` once `https://space.kosterman.com` is live:
    ```bash
    gh repo edit jkos21/space-demo --visibility public --accept-visibility-change-consequences \
      --description "Zero-dependency WebGL2 multi-scale universe evolution simulator from Big Bang to present day" \
      --homepage "https://space.kosterman.com"
    ```

---

## Next Up (Simulation Milestones)

### 1. Third Zoom Tier: Star Nursery → Solar System Formation (`kpc` → `pc` → `AU`)
Extend the continuous logarithmic zoom one level deeper from a galaxy's trailing spiral arm into an active H II molecular cloud nursery:
- Clickable star-nursery reticle markers nested inside the active galaxy's spiral arms.
- Dynamic scale bar and camera near/far clip plane spanning seamlessly from `Mpc` → `kpc` → `pc` → `AU`.
- Full GPU-evaluated formation sequence centered around ~`9.0–9.2 Gyr` (with smooth early/late states when scrubbing the full 13.8 Gyr timeline):
  - Turbulent dusty molecular cloud core collapsing under self-gravity.
  - Flattening into a rotating protoplanetary accretion disk with warm inner dust glow.
  - Ignition of a young G-type protostar with faint bipolar Herbig–Haro jets.
  - Planetesimal accretion carving concentric orbital dust gaps.
  - Settling into a mature planetary system with subtle orbital rings and sunlit planets.

### 2. Multi-Wavelength Telescope Filter (`Optical` · `Infrared` · `X-Ray / Radio` · `Dark Matter`)
Add a single minimalist spectral-band pill that transforms the exact same 3D simulation across every active zoom tier (Cosmic Web, Single Galaxy, and Star Nursery / Protoplanetary Disk):
- **Optical**: Current broadband starlight, rose H$\alpha$ nebulae, and absorptive dust lanes.
- **Infrared (JWST / ALMA-style)**: Dust lanes turn transparent or warmly emissive, piercing dusty cocoons to reveal embedded newborn stars, high-redshift proto-galaxies, and warm glowing protoplanetary disks.
- **X-Ray / Radio**: Highlights superheated intracluster medium (ICM) gas halos in galaxy clusters, shock-heated filaments, and bipolar relativistic AGN jets during Cosmic Noon.
- **Dark Matter**: Strips away baryonic light to expose the pure invisible gravitational scaffolding, cosmic web sheets, and halo/sub-halo potential wells driving structure formation.

---

## Future Milestones

### 3. Far-Future Timeline & Milky Way–Andromeda Merger (`13.8 Gyr` → `30+ Gyr`)
Extend the timeline scrubber past *Present Day* into the cosmic future:
- Dark-energy-accelerated expansion sweeping distant galaxy clusters beyond the visible horizon.
- An interactive binary spiral collision (Milky Way–Andromeda analog) inside the galaxy zoom tier, complete with GPU-evaluated sweeping tidal tails, merger-driven starburst bridge, dual-AGN flare, and dynamical relaxation into a golden elliptical galaxy.

### 4. Relativistic Gravitational Lensing & Central SMBH / Quasar Core Zoom
Bring extreme gravity effects to both the largest and smallest galactic scales:
- Screen-space gravitational lensing distortion around dense galaxy-cluster cores, bending background galaxies and light into Einstein rings and arcs.
- A deep zoom target at the heart of the active galaxy revealing the central supermassive black hole's photon ring, glowing warped accretion disk, and relativistic polar jets waxing from a blazing Cosmic Noon quasar (`3.5 Gyr`) to a quiet modern nucleus (`13.8 Gyr`).

### 5. Physics-Driven Procedural Web Audio & Guided Tour Mode
Layer subtle sensory depth and passive presentation onto the interactive demo:
- Zero-asset Web Audio synthesizer driven live by simulation uniforms—translating primordial BAO plasma acoustics, Pop III ignition, Cosmic Noon quasar intensity, and logarithmic `Mpc`–`kpc`–`AU` zoom transitions into gentle spatial soundscapes.
- An optional one-click guided camera flight sweeping continuously from the Big Bang plasma through the Cosmic Web, into a trailing spiral arm, and down into a forming solar system.
