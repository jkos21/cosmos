#!/usr/bin/env node
/**
 * Zero-dependency smoke, contract, CSP, GLSL, and physics verification script
 * for cosmos (Node 22+ stdlib only).
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];

function check(name, fn) {
  try {
    fn();
    console.log(`PASS  ${name}`);
  } catch (err) {
    failures.push({ name, err });
    console.error(`FAIL  ${name}: ${err.message}`);
  }
}

async function checkAsync(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
  } catch (err) {
    failures.push({ name, err });
    console.error(`FAIL  ${name}: ${err.message}`);
  }
}

function listFiles(dir, exts) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results.sort();
}

function assertBalancedDelimiters(source, label, openCh, closeCh) {
  let depth = 0;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === openCh) depth++;
    else if (ch === closeCh) {
      depth--;
      assert.ok(depth >= 0, `${label} has unmatched '${closeCh}' at index ${i}`);
    }
  }
  assert.equal(depth, 0, `${label} has ${depth} unclosed '${openCh}' delimiter(s)`);
}

function stripGlslComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
}

function assertAllFinite(arr, label) {
  assert.ok(arr && typeof arr.length === 'number' && arr.length > 0, `${label} must be non-empty`);
  for (let i = 0; i < arr.length; i++) {
    assert.ok(Number.isFinite(arr[i]), `${label}[${i}] is not finite: ${arr[i]}`);
  }
}

function assertObjectValuesFinite(obj, label) {
  const entries = Object.entries(obj);
  assert.ok(entries.length > 0, `${label} returned empty object`);
  for (const [k, v] of entries) {
    if (typeof v === 'number') {
      assert.ok(Number.isFinite(v), `${label}.${k} is not finite: ${v}`);
    }
  }
}

async function main() {
  const srcFiles = listFiles(path.join(ROOT, 'src'), ['.js', '.mjs']);
  const scriptFiles = listFiles(path.join(ROOT, 'scripts'), ['.js', '.mjs']);
  const htmlPath = path.join(ROOT, 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');

  // 1. Static asset existence & relative href/src resolution
  check('Required root files and src/ modules exist', () => {
    for (const rel of ['index.html', 'styles.css', 'favicon.svg', 'LICENSE', 'README.md', 'package.json']) {
      const full = path.join(ROOT, rel);
      assert.ok(fs.existsSync(full), `Missing required file: ${rel}`);
      assert.ok(fs.statSync(full).size > 0, `File is empty: ${rel}`);
    }
    assert.ok(srcFiles.length >= 8, `Expected at least 8 src/ modules, found ${srcFiles.length}`);

    const attrRe = /\b(?:href|src)\s*=\s*"([^"]+)"/g;
    let match;
    let resolvedCount = 0;
    while ((match = attrRe.exec(html)) !== null) {
      const ref = match[1];
      if (ref.startsWith('#') || ref.startsWith('data:')) continue;
      assert.ok(!/^https?:\/\//i.test(ref), `External URL disallowed in index.html: ${ref}`);
      const cleanRef = ref.split('?')[0].split('#')[0];
      const target = path.resolve(ROOT, cleanRef);
      assert.ok(fs.existsSync(target), `Unresolved index.html reference: ${ref}`);
      resolvedCount++;
    }
    assert.ok(resolvedCount >= 3, `Expected >= 3 resolved asset refs in index.html, got ${resolvedCount}`);
  });

  // 2. Strict zero-external-API / default-src 'self' CSP check
  check('Zero external http(s) asset or API URLs in runtime files', () => {
    const runtimeFiles = [
      htmlPath,
      path.join(ROOT, 'styles.css'),
      path.join(ROOT, 'favicon.svg'),
      ...srcFiles,
    ];
    const urlRe = /https?:\/\/[^\s"'`)>]+/gi;
    const allowedNamespaces = new Set(['http://www.w3.org/2000/svg']);
    for (const file of runtimeFiles) {
      const rel = path.relative(ROOT, file);
      const text = fs.readFileSync(file, 'utf8');
      const matches = text.match(urlRe) || [];
      for (const m of matches) {
        if (file.endsWith('.svg') && allowedNamespaces.has(m)) continue;
        assert.fail(`Unexpected external URL in ${rel}: ${m}`);
      }
    }
  });

  // 3. DOM ID contract check between src/main.js and index.html
  check('All document.getElementById() references in src/main.js exist in index.html', () => {
    const htmlIds = new Set();
    const idAttrRe = /\bid\s*=\s*"([^"]+)"/g;
    let m;
    while ((m = idAttrRe.exec(html)) !== null) {
      htmlIds.add(m[1]);
    }
    const mainJs = fs.readFileSync(path.join(ROOT, 'src', 'main.js'), 'utf8');
    const getByIdRe = /document\.getElementById\(\s*['"]([^'"]+)['"]\s*\)/g;
    const checked = new Set();
    while ((m = getByIdRe.exec(mainJs)) !== null) {
      const id = m[1];
      checked.add(id);
      assert.ok(htmlIds.has(id), `src/main.js references missing DOM id "${id}"`);
    }
    assert.ok(checked.size >= 10, `Expected >= 10 getElementById checks, found ${checked.size}`);
  });

  // 4. Node syntax check across all src/ and scripts/ JS/MJS files
  check('JS/MJS syntax check passes for src/ and scripts/', () => {
    const allJs = [...srcFiles, ...scriptFiles];
    assert.ok(allJs.length > 0, 'No JS files found');
    for (const file of allJs) {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    }
  });

  // 5. GLSL ES 3.00 shader structural lint
  await checkAsync('GLSL #version 300 es shader exports pass structural lint', async () => {
    const shaders = await import('../src/shaders.js');
    const entries = Object.entries(shaders).filter(
      ([name, val]) => /_(VS|FS)$/.test(name) && typeof val === 'string'
    );
    assert.ok(entries.length >= 15, `Expected >= 15 GLSL shader exports, found ${entries.length}`);

    for (const [name, src] of entries) {
      assert.ok(
        src.trimStart().startsWith('#version 300 es'),
        `${name} must start with #version 300 es`
      );
      const code = stripGlslComments(src);
      assert.ok(/\bvoid\s+main\s*\(\s*\)/.test(code), `${name} is missing void main()`);
      assertBalancedDelimiters(code, name, '{', '}');
      assertBalancedDelimiters(code, name, '(', ')');
      if (name.endsWith('_FS')) {
        assert.ok(
          /precision\s+highp\s+float\s*;/.test(code),
          `${name} fragment shader must declare precision highp float;`
        );
      }
    }
  });

  // 6. Deterministic cosmology, camera, simulation buffer & audio invariants
  await checkAsync('Cosmology integrator is strictly monotonic and finite', async () => {
    const { getCosmologyState, T_UNIVERSE_GYR, WAVELENGTH_BANDS } = await import('../src/cosmology.js');
    assert.ok(Array.isArray(WAVELENGTH_BANDS) && WAVELENGTH_BANDS.length === 4);

    let prevT = -Infinity;
    const samples = 100;
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      const s = getCosmologyState(u);
      assert.ok(Number.isFinite(s.tGyr), `tGyr non-finite at u=${u}`);
      assert.ok(Number.isFinite(s.a) && s.a > 0, `scale factor a invalid at u=${u}: ${s.a}`);
      assert.ok(Number.isFinite(s.z) && s.z >= -1e-6, `redshift z invalid at u=${u}: ${s.z}`);
      assert.ok(Number.isFinite(s.tCmbK) && s.tCmbK > 0, `tCmbK invalid at u=${u}: ${s.tCmbK}`);
      assert.ok(s.tGyr > prevT, `tGyr not strictly monotonic at u=${u}: ${s.tGyr} <= ${prevT}`);
      prevT = s.tGyr;
    }
    const s0 = getCosmologyState(0);
    const s1 = getCosmologyState(1);
    assert.ok(s0.tGyr >= 0 && s0.tGyr < 1e-6, `Expected tGyr(0) ~ 0, got ${s0.tGyr}`);
    assert.ok(
      Math.abs(s1.tGyr - T_UNIVERSE_GYR) < 0.01,
      `Expected tGyr(1) ~ ${T_UNIVERSE_GYR}, got ${s1.tGyr}`
    );
  });

  await checkAsync('Camera, procedural buffers, and audio targets are finite and non-empty', async () => {
    const { OrbitZoomCamera } = await import('../src/camera.js');
    const { generateCosmicWeb } = await import('../src/cosmic-web.js');
    const { generateGalaxySystem, generateGalaxyLOD } = await import('../src/galaxy-sim.js');
    const { generateNurserySystem } = await import('../src/nursery-sim.js');
    const { computeAudioTargets } = await import('../src/audio.js');
    const { getCosmologyState } = await import('../src/cosmology.js');

    const cam = new OrbitZoomCamera();
    assert.ok(Number.isFinite(cam.distance) && cam.distance > 0, 'Camera distance invalid');
    cam.update(0.016, 0);
    assertAllFinite(cam.view, 'cam.view');
    assertAllFinite(cam.proj, 'cam.proj');
    assertAllFinite(cam.viewProj, 'cam.viewProj');
    assertAllFinite(cam.viewProjRel, 'cam.viewProjRel');
    assertAllFinite(cam.skyInvViewProj, 'cam.skyInvViewProj');

    const cosmic = generateCosmicWeb(20261219);
    assert.ok(cosmic.featuredGalaxies.length > 0, 'cosmic.featuredGalaxies empty');
    for (const [key, val] of Object.entries(cosmic)) {
      if (ArrayBuffer.isView(val)) assertAllFinite(val, `cosmic.${key}`);
    }

    const galaxy = generateGalaxySystem();
    for (const [key, val] of Object.entries(galaxy)) {
      if (ArrayBuffer.isView(val)) assertAllFinite(val, `galaxy.${key}`);
    }

    const lod = generateGalaxyLOD();
    for (const [key, val] of Object.entries(lod)) {
      if (ArrayBuffer.isView(val)) assertAllFinite(val, `lod.${key}`);
    }

    const nursery = generateNurserySystem();
    assert.ok(nursery.anchors.length > 0, 'nursery.anchors empty');
    for (const [key, val] of Object.entries(nursery)) {
      if (ArrayBuffer.isView(val)) assertAllFinite(val, `nursery.${key}`);
    }

    for (const u of [0, 0.1, 0.22, 0.58, 0.82, 1.0]) {
      const state = getCosmologyState(u);
      const targets = computeAudioTargets({
        u,
        tGyr: state.tGyr,
        a: state.a,
        aVis: state.aVis,
        z: state.z,
        webGrowth: state.webGrowth,
        tCmbK: state.tCmbK,
        sfr: state.sfr,
        logDist: cam.logDist,
        zoomFactor: cam.zoomFactor,
        nurseryZoomFactor: cam.nurseryZoomFactor,
        bandWeights: [1, 0, 0, 0],
        playing: true,
      });
      assertObjectValuesFinite(targets, `computeAudioTargets(u=${u})`);
    }
  });

  // 7. Cookieless /_feature/* ping helper contract
  await checkAsync('featurePing emits deduplicated low-priority GET pings and suppresses errors', async () => {
    const { pingFeature, resetSeenFeaturesForTests } = await import('../src/featurePing.js');
    resetSeenFeaturesForTests();

    const calls = [];
    const mockFetch = (url, opts) => {
      calls.push({ url, opts });
      return Promise.resolve({ ok: true });
    };

    const slugs = ['scale-galaxy', 'scale-nursery', 'wavelength-filter', 'soundscape-audio'];
    for (const slug of slugs) {
      assert.equal(pingFeature(slug, mockFetch), true, `Expected first ping for ${slug} to fire`);
      assert.equal(pingFeature(slug, mockFetch), false, `Expected duplicate ping for ${slug} to be ignored`);
    }
    assert.equal(calls.length, slugs.length, `Expected ${slugs.length} fetch calls, got ${calls.length}`);

    for (let i = 0; i < slugs.length; i++) {
      assert.equal(calls[i].url, `/_feature/${slugs[i]}`);
      assert.deepEqual(calls[i].opts, {
        method: 'GET',
        keepalive: true,
        cache: 'no-store',
        priority: 'low',
      });
    }

    for (const bad of ['', 'UPPER', '../etc/passwd', '-leading-dash', 'a/b', 'a'.repeat(65)]) {
      assert.equal(pingFeature(bad, mockFetch), false, `Expected invalid slug "${bad}" to be rejected`);
    }
    assert.equal(calls.length, slugs.length, 'Invalid slugs must not trigger fetch');

    resetSeenFeaturesForTests();
    assert.equal(
      pingFeature('scale-galaxy', () => {
        throw new Error('sync failure');
      }),
      false,
      'Synchronous fetch errors must be caught and return false'
    );
    resetSeenFeaturesForTests();
    assert.equal(
      pingFeature('scale-galaxy', () => Promise.reject(new Error('async failure'))),
      true,
      'Async fetch rejections must be suppressed without throwing'
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    resetSeenFeaturesForTests();
  });

  if (failures.length > 0) {
    console.error(`\n${failures.length} verification check(s) failed.`);
    process.exit(1);
  }
  console.log('\nAll cosmos smoke verification checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
