# Cosmos Simulator — Roadmap

## Guiding Principles
- **GPU-first determinism**: Keep particle evolution, morphology, and effects evaluated in stateless WebGL2 shaders so scrubbing anywhere along the timeline stays instant and smooth at 60+ FPS with zero dependencies.
- **Astrophysical fidelity**: Ground scales, colors, rotation directions, and phase transitions in real $\Lambda$CDM cosmology, stellar evolution, and galactic dynamics, balanced for visual clarity.
- **Minimal interface**: Keep the canvas edge-to-edge and add only high-signal controls (scale toggles, concise telemetry, and clickable in-scene anchors) without sidebars or clutter.

---

## Next Up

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
