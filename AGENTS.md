# AGENTS.md — Orchestrator Pattern & Git Worktree Workflow

This document defines mandatory engineering and agent-coordination rules for `space-demo`. It is loaded as an always-on workspace rule.

## 1. Project Overview & Module Ownership

`space-demo` is a zero-dependency vanilla ES modules + WebGL2 interactive universe evolution simulator (`npm start` runs `python3 -m http.server 8123`). All changes must align with [ROADMAP.md](./ROADMAP.md):

- **GPU-first determinism**: Evaluate particle evolution, morphology, and effects in stateless WebGL2 shaders for smooth 60+ FPS scrubbing with zero dependencies.
- **Astrophysical fidelity**: Ground scales, colors, rotation directions, and phase transitions in real ΛCDM cosmology, stellar evolution, and galactic dynamics, balanced for visual clarity.
- **Minimal interface**: Keep the canvas edge-to-edge with only high-signal controls and clickable in-scene anchors.

### File Ownership Boundaries

Use these module boundaries to partition parallel work and prevent merge conflicts:

| Files | Responsibility |
| :--- | :--- |
| `index.html`, `styles.css` | DOM shell, HUD layout, controls, projected markers, accessibility. |
| `src/main.js` | App bootstrap, UI event wiring, animation loop, HUD and marker DOM updates. |
| `src/cosmology.js` | Timeline mapping (`0..1000` slider ↔ cosmic age / redshift / temperature / epochs) and scale helpers. |
| `src/camera.js` | Orbit/pan/logarithmic zoom camera and view/projection matrices. |
| `src/cosmic-web.js` | Procedural cosmic web particle, filament, and galaxy anchor generation. |
| `src/galaxy-sim.js` | Procedural single-galaxy particle and morphology attribute generation. |
| `src/renderer.js` | WebGL2 context, VAO/VBO management, post-processing FBOs, uniform binding, draw passes. |
| `src/shaders.js` | WebGL2 GLSL `#version 300 es` vertex and fragment shaders. |

---

## 2. Mandatory Orchestrator Pattern

### Primary Agent Role

For any **non-trivial feature, multi-file change, or roadmap milestone**, the primary agent MUST act strictly as an **Orchestrator** (architect, task dispatcher, integrator, and verifier) rather than implementing everything monolithically inline.

### Direct Execution Exception

Only trivial single-file edits (typos, minor tuning constants, small docs tweaks) and pure read-only Q&A may be executed directly without subagent delegation.

### 4-Stage Orchestration Lifecycle

1. **Decompose & Lock Contracts**
   - Split work along the module ownership boundaries above.
   - Lock shared contracts before dispatching parallel workers: exported function signatures, VBO attribute layouts, GLSL uniform names/types, and DOM element IDs.
   - When multiple parallel tasks touch a shared interface, commit minimal interface stubs on the base branch first if needed.

2. **Dispatch Specialized Subagents**
   - Launch focused subagents via `invoke_subagent` with distinct roles:
     - `research` (`Workspace: "inherit"`): Read-only exploration, physics/math checks, or code audits.
     - `self` (`Workspace: "share"` — isolated worktree): Bounded code implementation. Every brief MUST specify:
       - Owned files (allowed to edit)
       - Off-limits files (must not edit)
       - Locked interface contracts
       - Local verification criteria
     - `browser` (`Workspace: "inherit"`): Live WebGL2 rendering, shader compilation, console error, and HUD verification.

3. **Integrate & Reconcile**
   - Inspect diffs/commits produced in each worker worktree.
   - Merge cleanly onto the integration branch or `main`.
   - Wire any cross-module seams (for example, `src/main.js` ↔ `src/renderer.js`) during integration.

4. **Verify End-to-End**
   - Serve the integrated branch via `python3 -m http.server`.
   - Verify in the browser: no WebGL2 shader compile/link errors, zero uncaught console errors, smooth timeline scrubbing, and working zoom transitions before marking work complete.

---

## 3. Mandatory Git Worktree Isolation

### Core Rule

Keep the root working directory clean on `main`. Never run concurrent write operations in the same working tree. Isolate feature branches and write-capable subagent edits in dedicated Git worktrees.

### Mechanism A — Antigravity Subagent Worktrees (Preferred for Subagent Delegation)

- Always pass `Workspace: "share"` (or `Workspace: "branch"` when full clone isolation is required) when invoking write-capable `self` subagents via `invoke_subagent`.
- Integrate or merge all subagent edits/commits into the target branch **before** killing or closing out a subagent (`manage_subagents` `kill` deletes `share`/`branch` workspaces).

### Mechanism B — Explicit CLI Git Worktrees (For Feature Branches & Multi-Step Integration)

- **Location convention**: `.worktrees/<slug>` (gitignored via `.gitignore`).
- **Branch naming**: `feat/<slug>`, `fix/<slug>`, `refactor/<slug>`, `chore/<slug>`.
- **Standard commands**:

```bash
# Create a dedicated worktree branched from main
git worktree add -b feat/<slug> .worktrees/<slug> main

# Inspect active worktrees
git worktree list

# Integrate from the root working directory on main after verification
git merge --no-ff feat/<slug>

# Clean up immediately after merge
git worktree remove .worktrees/<slug>
git branch -d feat/<slug>
git worktree prune
```

### Concurrency & Local Server Guardrails

- Strictly **one write-capable agent per worktree**.
- Partition file ownership across concurrent worktrees. Avoid having two active worktrees heavily edit overlapping sections of `src/shaders.js` or `src/renderer.js` at the same time; sequence those changes or split shader passes/modules cleanly first.
- Assign unique HTTP ports per worktree when running `python3 -m http.server <port>` so parallel verification servers never collide:
  - `8123` for `main` (root working directory)
  - `8124+` for worktrees
