/**
 * HDR WebGL2 Renderer with RGBA16F floating-point framebuffers (RGBA8 fallback),
 * 4-octave separable HDR Bloom pyramid, and ACES Filmic composite pass.
 */

import {
  QUAD_VS,
  BACKGROUND_FS,
  COSMIC_WEB_VS,
  COSMIC_GAS_VS,
  PARTICLE_FS,
  SOFT_SPLAT_FS,
  GALAXY_STAR_VS,
  GALAXY_SPLAT_VS,
  DUST_SPLAT_FS,
  GALAXY_LOD_VS,
  BLOOM_PREFILTER_FS,
  BLOOM_BLUR_FS,
  COMPOSITE_FS,
} from './shaders.js';
import { getGalaxyWorldPosition } from './cosmic-web.js';
import { buildModelMatrix } from './camera.js';

function compileShader(gl, type, source) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`Shader compile error: ${log}`);
  }
  return sh;
}

function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${log}`);
  }
  return prog;
}

function getUniforms(gl, prog, names) {
  const u = {};
  for (const name of names) {
    u[name] = gl.getUniformLocation(prog, name);
  }
  return u;
}

function createRenderTarget(gl, width, height, useHDR, linearFloat) {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  const internalFormat = useHDR ? gl.RGBA16F : gl.RGBA8;
  const type = useHDR ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, gl.RGBA, type, null);

  const filter = useHDR && !linearFloat ? gl.NEAREST : gl.LINEAR;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, tex, width: w, height: h, ok };
}

function destroyTarget(gl, target) {
  if (!target) return;
  gl.deleteTexture(target.tex);
  gl.deleteFramebuffer(target.fbo);
}

export class UniverseRenderer {
  constructor(canvas, cosmicData, galaxyData, lodData) {
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 unavailable');
    }
    this.gl = gl;
    this.canvas = canvas;
    this.cosmicData = cosmicData;
    this.galaxyData = galaxyData;
    this.lodData = lodData;

    // Probe HDR float framebuffer capabilities
    this.extColorBufFloat = !!gl.getExtension('EXT_color_buffer_float');
    this.extFloatLinear = !!gl.getExtension('OES_texture_float_linear');
    this.useHDR = this.extColorBufFloat;

    this.width = 1280;
    this.height = 720;
    this.dpr = 1;

    this.sceneRT = null;
    this.bloomRTs = []; // 4 levels, each with { a, b }

    this.modelMat = new Float32Array(16);
    this._initPrograms();
    this._initGeometry();
    this.resize(window.innerWidth, window.innerHeight);
  }

  _initPrograms() {
    const gl = this.gl;

    this.bgProg = createProgram(gl, QUAD_VS, BACKGROUND_FS);
    this.bgU = getUniforms(gl, this.bgProg, [
      'u_invViewProj', 'u_resolution', 'u_u', 'u_timeSec', 'u_zoom',
    ]);

    this.webProg = createProgram(gl, COSMIC_WEB_VS, PARTICLE_FS);
    this.webU = getUniforms(gl, this.webProg, [
      'u_viewProj', 'u_camPos', 'u_dpr', 'u_u', 'u_tGyr',
      'u_aVis', 'u_webGrowth', 'u_zoom', 'u_aspectHeight',
    ]);

    this.gasProg = createProgram(gl, COSMIC_GAS_VS, SOFT_SPLAT_FS);
    this.gasU = getUniforms(gl, this.gasProg, [
      'u_viewProj', 'u_camPos', 'u_dpr', 'u_u',
      'u_aVis', 'u_webGrowth', 'u_zoom', 'u_aspectHeight',
    ]);

    this.galStarProg = createProgram(gl, GALAXY_STAR_VS, PARTICLE_FS);
    this.galStarU = getUniforms(gl, this.galStarProg, [
      'u_viewProj', 'u_model', 'u_camPos', 'u_dpr', 'u_u', 'u_tGyr',
      'u_zoom', 'u_aspectHeight', 'u_armCount', 'u_spiralTight',
      'u_barStrength', 'u_ellipticity', 'u_starFormation',
      'u_diskTint', 'u_bulgeTint', 'u_agnStrength',
    ]);

    this.galSplatAddProg = createProgram(gl, GALAXY_SPLAT_VS, SOFT_SPLAT_FS);
    this.galSplatAddU = getUniforms(gl, this.galSplatAddProg, [
      'u_viewProj', 'u_model', 'u_camPos', 'u_dpr', 'u_u', 'u_tGyr',
      'u_zoom', 'u_aspectHeight', 'u_mode', 'u_armCount', 'u_spiralTight',
      'u_barStrength', 'u_ellipticity', 'u_starFormation',
      'u_diskTint', 'u_bulgeTint', 'u_agnStrength',
    ]);

    this.galDustProg = createProgram(gl, GALAXY_SPLAT_VS, DUST_SPLAT_FS);
    this.galDustU = getUniforms(gl, this.galDustProg, [
      'u_viewProj', 'u_model', 'u_camPos', 'u_dpr', 'u_u', 'u_tGyr',
      'u_zoom', 'u_aspectHeight', 'u_mode', 'u_armCount', 'u_spiralTight',
      'u_barStrength', 'u_ellipticity', 'u_starFormation',
      'u_diskTint', 'u_bulgeTint', 'u_agnStrength',
    ]);

    this.lodProg = createProgram(gl, GALAXY_LOD_VS, PARTICLE_FS);
    this.lodU = getUniforms(gl, this.lodProg, [
      'u_viewProj', 'u_model', 'u_camPos', 'u_dpr', 'u_tGyr',
      'u_aspectHeight', 'u_fade', 'u_diskTint', 'u_bulgeTint',
      'u_armCount', 'u_ellipticity',
    ]);

    this.bloomPreProg = createProgram(gl, QUAD_VS, BLOOM_PREFILTER_FS);
    this.bloomPreU = getUniforms(gl, this.bloomPreProg, ['u_tex', 'u_threshold']);

    this.bloomBlurProg = createProgram(gl, QUAD_VS, BLOOM_BLUR_FS);
    this.bloomBlurU = getUniforms(gl, this.bloomBlurProg, ['u_tex', 'u_dir']);

    this.compProg = createProgram(gl, QUAD_VS, COMPOSITE_FS);
    this.compU = getUniforms(gl, this.compProg, [
      'u_scene', 'u_bloom1', 'u_bloom2', 'u_bloom3', 'u_bloom4',
      'u_u', 'u_bloomStrength', 'u_exposure',
    ]);
  }

  _initGeometry() {
    const gl = this.gl;
    this.emptyVAO = gl.createVertexArray();

    // 1. Cosmic Web Particles VAO
    this.webVAO = gl.createVertexArray();
    gl.bindVertexArray(this.webVAO);
    this._bindAttr(0, this.cosmicData.posArr, 3);
    this._bindAttr(1, this.cosmicData.dispArr, 3);
    this._bindAttr(2, this.cosmicData.haloArr, 3);
    this._bindAttr(3, this.cosmicData.metaArr, 3);

    // 2. Cosmic Gas Splats VAO
    this.gasVAO = gl.createVertexArray();
    gl.bindVertexArray(this.gasVAO);
    this._bindAttr(0, this.cosmicData.gasPos, 3);
    this._bindAttr(1, this.cosmicData.gasDisp, 3);
    this._bindAttr(2, this.cosmicData.gasMeta, 4);

    // 3. Single Galaxy Stars VAO
    this.galStarVAO = gl.createVertexArray();
    gl.bindVertexArray(this.galStarVAO);
    this._bindAttr(0, this.galaxyData.diskArr, 4);
    this._bindAttr(1, this.galaxyData.clumpArr, 4);
    this._bindAttr(2, this.galaxyData.propsArr, 4);

    // 4. Single Galaxy Volumetric Splats / Dust VAO
    this.galSplatVAO = gl.createVertexArray();
    gl.bindVertexArray(this.galSplatVAO);
    this._bindAttr(0, this.galaxyData.sDiskArr, 4);
    this._bindAttr(1, this.galaxyData.sClumpArr, 4);
    this._bindAttr(2, this.galaxyData.sPropsArr, 4);

    // 5. Neighbor LOD Galaxy VAO
    this.lodVAO = gl.createVertexArray();
    gl.bindVertexArray(this.lodVAO);
    this._bindAttr(0, this.lodData.diskArr, 4);
    this._bindAttr(1, this.lodData.propsArr, 4);

    gl.bindVertexArray(null);
  }

  _bindAttr(loc, data, size) {
    const gl = this.gl;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  }

  resize(cssWidth, cssHeight) {
    const gl = this.gl;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, Math.floor(cssWidth * this.dpr));
    this.height = Math.max(1, Math.floor(cssHeight * this.dpr));
    this.canvas.width = this.width;
    this.canvas.height = this.height;

    this._rebuildFramebuffers();
  }

  _rebuildFramebuffers() {
    const gl = this.gl;
    destroyTarget(gl, this.sceneRT);
    for (const pair of this.bloomRTs) {
      destroyTarget(gl, pair.a);
      destroyTarget(gl, pair.b);
    }
    this.bloomRTs = [];

    let rt = createRenderTarget(gl, this.width, this.height, this.useHDR, this.extFloatLinear);
    if (!rt.ok && this.useHDR) {
      destroyTarget(gl, rt);
      this.useHDR = false;
      rt = createRenderTarget(gl, this.width, this.height, false, false);
    }
    this.sceneRT = rt;

    let bw = Math.max(1, this.width >> 1);
    let bh = Math.max(1, this.height >> 1);
    for (let i = 0; i < 4; i++) {
      const a = createRenderTarget(gl, bw, bh, this.useHDR, this.extFloatLinear);
      const b = createRenderTarget(gl, bw, bh, this.useHDR, this.extFloatLinear);
      this.bloomRTs.push({ a, b });
      bw = Math.max(1, bw >> 1);
      bh = Math.max(1, bh >> 1);
    }
  }

  _setGalaxyUniforms(prog, u, galaxy, camera, state, zoom) {
    const gl = this.gl;
    gl.useProgram(prog);
    gl.uniformMatrix4fv(u.u_viewProj, false, camera.viewProj);
    gl.uniformMatrix4fv(u.u_model, false, this.modelMat);
    gl.uniform3fv(u.u_camPos, camera.eye);
    gl.uniform1f(u.u_dpr, this.dpr);
    gl.uniform1f(u.u_u, state.u);
    gl.uniform1f(u.u_tGyr, state.tGyr);
    gl.uniform1f(u.u_zoom, zoom);
    gl.uniform1f(u.u_aspectHeight, this.height);

    gl.uniform1f(u.u_armCount, galaxy.armCount);
    gl.uniform1f(u.u_spiralTight, galaxy.spiralTightness);
    gl.uniform1f(u.u_barStrength, galaxy.barStrength);
    gl.uniform1f(u.u_ellipticity, galaxy.ellipticity);
    gl.uniform1f(u.u_starFormation, galaxy.starFormation);
    gl.uniform3fv(u.u_diskTint, galaxy.diskTint);
    gl.uniform3fv(u.u_bulgeTint, galaxy.bulgeTint);
    gl.uniform1f(u.u_agnStrength, galaxy.agnStrength);
  }

  render(camera, state, activeGalaxy, elapsedSec) {
    const gl = this.gl;
    const zoom = camera.zoomFactor;

    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);

    // 1. Render scene into offscreen HDR FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneRT.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.disable(gl.BLEND);

    // Pass A: Ray-directed Big Bang plasma / CMB / Deep-space background
    gl.useProgram(this.bgProg);
    gl.bindVertexArray(this.emptyVAO);
    gl.uniformMatrix4fv(this.bgU.u_invViewProj, false, camera.invViewProj);
    gl.uniform2f(this.bgU.u_resolution, this.width, this.height);
    gl.uniform1f(this.bgU.u_u, state.u);
    gl.uniform1f(this.bgU.u_timeSec, elapsedSec);
    gl.uniform1f(this.bgU.u_zoom, zoom);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Pass B: Volumetric cosmic web gas & UV reionization bubbles (additive)
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.gasProg);
    gl.bindVertexArray(this.gasVAO);
    gl.uniformMatrix4fv(this.gasU.u_viewProj, false, camera.viewProj);
    gl.uniform3fv(this.gasU.u_camPos, camera.eye);
    gl.uniform1f(this.gasU.u_dpr, this.dpr);
    gl.uniform1f(this.gasU.u_u, state.u);
    gl.uniform1f(this.gasU.u_aVis, state.aVis);
    gl.uniform1f(this.gasU.u_webGrowth, state.webGrowth);
    gl.uniform1f(this.gasU.u_zoom, zoom);
    gl.uniform1f(this.gasU.u_aspectHeight, this.height);
    gl.drawArrays(gl.POINTS, 0, this.cosmicData.gasCount);

    // Pass C: 90,000 Cosmic Web Particles (additive)
    gl.useProgram(this.webProg);
    gl.bindVertexArray(this.webVAO);
    gl.uniformMatrix4fv(this.webU.u_viewProj, false, camera.viewProj);
    gl.uniform3fv(this.webU.u_camPos, camera.eye);
    gl.uniform1f(this.webU.u_dpr, this.dpr);
    gl.uniform1f(this.webU.u_u, state.u);
    gl.uniform1f(this.webU.u_tGyr, state.tGyr);
    gl.uniform1f(this.webU.u_aVis, state.aVis);
    gl.uniform1f(this.webU.u_webGrowth, state.webGrowth);
    gl.uniform1f(this.webU.u_zoom, zoom);
    gl.uniform1f(this.webU.u_aspectHeight, this.height);
    gl.drawArrays(gl.POINTS, 0, this.cosmicData.particleCount);

    // Pass D: Miniature LOD disks at featured galaxy nodes when viewing cosmic web
    const lodFade = Math.max(0, 1.0 - Math.max(0, (zoom - 0.35) / 0.45));
    if (lodFade > 0.02 && state.u > 0.24) {
      gl.useProgram(this.lodProg);
      gl.bindVertexArray(this.lodVAO);
      gl.uniformMatrix4fv(this.lodU.u_viewProj, false, camera.viewProj);
      gl.uniform3fv(this.lodU.u_camPos, camera.eye);
      gl.uniform1f(this.lodU.u_dpr, this.dpr);
      gl.uniform1f(this.lodU.u_tGyr, state.tGyr);
      gl.uniform1f(this.lodU.u_aspectHeight, this.height);
      gl.uniform1f(this.lodU.u_fade, lodFade);

      for (const g of this.cosmicData.featuredGalaxies) {
        if (g.id === activeGalaxy.id && zoom > 0.22) continue;
        const gPos = getGalaxyWorldPosition(g, state.aVis, state.webGrowth);
        buildModelMatrix(this.modelMat, gPos, 1.35 * g.radiusScale, g.tilt[0], g.tilt[1]);
        gl.uniformMatrix4fv(this.lodU.u_model, false, this.modelMat);
        gl.uniform3fv(this.lodU.u_diskTint, g.diskTint);
        gl.uniform3fv(this.lodU.u_bulgeTint, g.bulgeTint);
        gl.uniform1f(this.lodU.u_armCount, g.armCount);
        gl.uniform1f(this.lodU.u_ellipticity, g.ellipticity);
        gl.drawArrays(gl.POINTS, 0, this.lodData.count);
      }
    }

    // Pass E: High-resolution Active Single Galaxy (65k stars + 2.8k dust & nebulae)
    if (zoom > 0.16 && state.u > 0.04) {
      const activePos = getGalaxyWorldPosition(activeGalaxy, state.aVis, state.webGrowth);
      const galScale = 0.56 * activeGalaxy.radiusScale;
      buildModelMatrix(
        this.modelMat,
        activePos,
        galScale,
        activeGalaxy.tilt[0],
        activeGalaxy.tilt[1]
      );

      // E1: Absorptive Dark Dust Lanes (alpha blend behind additive stars)
      if (state.tGyr > 1.75) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        this._setGalaxyUniforms(this.galDustProg, this.galDustU, activeGalaxy, camera, state, zoom);
        gl.uniform1f(this.galDustU.u_mode, 0.0);
        gl.bindVertexArray(this.galSplatVAO);
        gl.drawArrays(gl.POINTS, 0, this.galaxyData.splatCount);
      }

      // E2: Volumetric H-alpha / Blue spiral gas / AGN glow (additive)
      gl.blendFunc(gl.ONE, gl.ONE);
      this._setGalaxyUniforms(this.galSplatAddProg, this.galSplatAddU, activeGalaxy, camera, state, zoom);
      gl.uniform1f(this.galSplatAddU.u_mode, 1.0);
      gl.bindVertexArray(this.galSplatVAO);
      gl.drawArrays(gl.POINTS, 0, this.galaxyData.splatCount);

      // E3: 65,000 Galaxy Stars (additive)
      this._setGalaxyUniforms(this.galStarProg, this.galStarU, activeGalaxy, camera, state, zoom);
      gl.bindVertexArray(this.galStarVAO);
      gl.drawArrays(gl.POINTS, 0, this.galaxyData.starCount);
    }

    // 2. Multi-Octave HDR Bloom Pyramid
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.emptyVAO);

    // Prefilter scene -> bloom[0].a
    let prevTex = this.sceneRT.tex;
    const b0 = this.bloomRTs[0];
    gl.bindFramebuffer(gl.FRAMEBUFFER, b0.a.fbo);
    gl.viewport(0, 0, b0.a.width, b0.a.height);
    gl.useProgram(this.bloomPreProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, prevTex);
    gl.uniform1i(this.bloomPreU.u_tex, 0);
    gl.uniform1f(this.bloomPreU.u_threshold, zoom > 0.5 ? 0.92 : 0.72);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Separable Gaussian blur down each octave
    gl.useProgram(this.bloomBlurProg);
    gl.uniform1i(this.bloomBlurU.u_tex, 0);

    for (let i = 0; i < this.bloomRTs.length; i++) {
      const lvl = this.bloomRTs[i];
      // Downsample copy from previous level's blurred b into lvl.a (for i > 0)
      if (i > 0) {
        const src = this.bloomRTs[i - 1].b;
        gl.bindFramebuffer(gl.FRAMEBUFFER, lvl.a.fbo);
        gl.viewport(0, 0, lvl.a.width, lvl.a.height);
        gl.bindTexture(gl.TEXTURE_2D, src.tex);
        gl.uniform2f(this.bloomBlurU.u_dir, 1.0 / src.width, 0.0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }

      // Horizontal blur: a -> b
      gl.bindFramebuffer(gl.FRAMEBUFFER, lvl.b.fbo);
      gl.viewport(0, 0, lvl.b.width, lvl.b.height);
      gl.bindTexture(gl.TEXTURE_2D, lvl.a.tex);
      gl.uniform2f(this.bloomBlurU.u_dir, 1.25 / lvl.a.width, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Vertical blur: b -> a
      gl.bindFramebuffer(gl.FRAMEBUFFER, lvl.a.fbo);
      gl.viewport(0, 0, lvl.a.width, lvl.a.height);
      gl.bindTexture(gl.TEXTURE_2D, lvl.b.tex);
      gl.uniform2f(this.bloomBlurU.u_dir, 0.0, 1.25 / lvl.b.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Final light H pass into b for clean sampling
      gl.bindFramebuffer(gl.FRAMEBUFFER, lvl.b.fbo);
      gl.viewport(0, 0, lvl.b.width, lvl.b.height);
      gl.bindTexture(gl.TEXTURE_2D, lvl.a.tex);
      gl.uniform2f(this.bloomBlurU.u_dir, 1.0 / lvl.a.width, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // 3. Final ACES Filmic Composite to Screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.compProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneRT.tex);
    gl.uniform1i(this.compU.u_scene, 0);

    for (let i = 0; i < 4; i++) {
      gl.activeTexture(gl.TEXTURE1 + i);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomRTs[i].b.tex);
      gl.uniform1i(this.compU[`u_bloom${i + 1}`], 1 + i);
    }

    gl.uniform1f(this.compU.u_u, state.u);
    gl.uniform1f(this.compU.u_bloomStrength, zoom > 0.5 ? 0.36 : 0.56);
    gl.uniform1f(this.compU.u_exposure, zoom > 0.5 ? 1.02 : 1.08);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindVertexArray(null);
  }
}
