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
  GALAXY_JET_VS,
  GALAXY_DM_VS,
  NURSERY_PARTICLE_VS,
  NURSERY_SPLAT_VS,
  NURSERY_PLANET_VS,
  NURSERY_PLANET_FS,
  BLOOM_PREFILTER_FS,
  BLOOM_BLUR_FS,
  COMPOSITE_FS,
} from './shaders.js';
import { getGalaxyWorldPosition } from './cosmic-web.js';
import { getNurseryWorldPosition } from './nursery-sim.js';
import { buildModelMatrix } from './camera.js';

export const DEFAULT_BAND = new Float32Array([1, 0, 0, 0]);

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
  constructor(canvas, cosmicData, galaxyData, lodData, nurseryData = null) {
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
    this.nurseryData = nurseryData;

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
    this.nurseryModelMat = new Float32Array(16);
    this.galCamRel = new Float64Array(3);
    this.nurseryCamRel = new Float64Array(3);
    this.nurseryWorldPos = new Float64Array(3);
    this._bandBuf = new Float32Array([1, 0, 0, 0]);
    this._initPrograms();
    this._initGeometry();
    this.resize(window.innerWidth, window.innerHeight);
  }

  _initPrograms() {
    const gl = this.gl;

    this.bgProg = createProgram(gl, QUAD_VS, BACKGROUND_FS);
    this.bgU = getUniforms(gl, this.bgProg, [
      'u_invViewProj', 'u_resolution', 'u_u', 'u_timeSec', 'u_zoom', 'u_nurseryZoom', 'u_band',
    ]);

    this.webProg = createProgram(gl, COSMIC_WEB_VS, PARTICLE_FS);
    this.webU = getUniforms(gl, this.webProg, [
      'u_viewProj', 'u_camPos', 'u_dpr', 'u_u', 'u_tGyr',
      'u_aVis', 'u_webGrowth', 'u_zoom', 'u_nurseryZoom', 'u_band', 'u_aspectHeight',
    ]);

    this.gasProg = createProgram(gl, COSMIC_GAS_VS, SOFT_SPLAT_FS);
    this.gasU = getUniforms(gl, this.gasProg, [
      'u_viewProj', 'u_camPos', 'u_dpr', 'u_u',
      'u_aVis', 'u_webGrowth', 'u_zoom', 'u_nurseryZoom', 'u_band', 'u_aspectHeight',
    ]);

    this.galStarProg = createProgram(gl, GALAXY_STAR_VS, PARTICLE_FS);
    this.galStarU = getUniforms(gl, this.galStarProg, [
      'u_viewProj', 'u_model', 'u_camPos', 'u_dpr', 'u_u', 'u_tGyr',
      'u_zoom', 'u_nurseryZoom', 'u_band', 'u_aspectHeight', 'u_armCount', 'u_spiralTight',
      'u_barStrength', 'u_ellipticity', 'u_starFormation',
      'u_diskTint', 'u_bulgeTint', 'u_agnStrength',
    ]);

    this.galSplatAddProg = createProgram(gl, GALAXY_SPLAT_VS, SOFT_SPLAT_FS);
    this.galSplatAddU = getUniforms(gl, this.galSplatAddProg, [
      'u_viewProj', 'u_model', 'u_camPos', 'u_dpr', 'u_u', 'u_tGyr',
      'u_zoom', 'u_nurseryZoom', 'u_band', 'u_aspectHeight', 'u_mode', 'u_armCount', 'u_spiralTight',
      'u_barStrength', 'u_ellipticity', 'u_starFormation',
      'u_diskTint', 'u_bulgeTint', 'u_agnStrength',
    ]);

    this.galDustProg = createProgram(gl, GALAXY_SPLAT_VS, DUST_SPLAT_FS);
    this.galDustU = getUniforms(gl, this.galDustProg, [
      'u_viewProj', 'u_model', 'u_camPos', 'u_dpr', 'u_u', 'u_tGyr',
      'u_zoom', 'u_nurseryZoom', 'u_band', 'u_aspectHeight', 'u_mode', 'u_armCount', 'u_spiralTight',
      'u_barStrength', 'u_ellipticity', 'u_starFormation',
      'u_diskTint', 'u_bulgeTint', 'u_agnStrength',
    ]);

    this.galJetProg = createProgram(gl, GALAXY_JET_VS, SOFT_SPLAT_FS);
    this.galJetU = getUniforms(gl, this.galJetProg, [
      'u_viewProj', 'u_model', 'u_camPos', 'u_dpr', 'u_u', 'u_tGyr',
      'u_zoom', 'u_nurseryZoom', 'u_band', 'u_aspectHeight', 'u_agnStrength',
    ]);

    this.galDmProg = createProgram(gl, GALAXY_DM_VS, PARTICLE_FS);
    this.galDmU = getUniforms(gl, this.galDmProg, [
      'u_viewProj', 'u_model', 'u_camPos', 'u_dpr', 'u_u', 'u_tGyr',
      'u_zoom', 'u_nurseryZoom', 'u_band', 'u_aspectHeight',
    ]);

    this.lodProg = createProgram(gl, GALAXY_LOD_VS, PARTICLE_FS);
    this.lodU = getUniforms(gl, this.lodProg, [
      'u_viewProj', 'u_model', 'u_camPos', 'u_dpr', 'u_u', 'u_tGyr',
      'u_aspectHeight', 'u_fade', 'u_nurseryZoom', 'u_band', 'u_diskTint', 'u_bulgeTint',
      'u_armCount', 'u_ellipticity',
    ]);

    const nurseryBaseUniforms = [
      'u_viewProj', 'u_viewRel', 'u_model', 'u_dpr', 'u_u', 'u_tGyr', 'u_timeSec',
      'u_zoom', 'u_nurseryZoom', 'u_band', 'u_aspectHeight',
      'u_tCollapse', 'u_tIgnite', 'u_tGaps', 'u_tMature', 'u_isActiveNursery',
    ];
    const nurserySplatUniforms = [...nurseryBaseUniforms, 'u_mode'];

    this.nurseryPartProg = createProgram(gl, NURSERY_PARTICLE_VS, PARTICLE_FS);
    this.nurseryPartU = getUniforms(gl, this.nurseryPartProg, nurseryBaseUniforms);

    this.nurserySplatAddProg = createProgram(gl, NURSERY_SPLAT_VS, SOFT_SPLAT_FS);
    this.nurserySplatAddU = getUniforms(gl, this.nurserySplatAddProg, nurserySplatUniforms);

    this.nurseryDustProg = createProgram(gl, NURSERY_SPLAT_VS, DUST_SPLAT_FS);
    this.nurseryDustU = getUniforms(gl, this.nurseryDustProg, nurserySplatUniforms);

    this.nurseryPlanetProg = createProgram(gl, NURSERY_PLANET_VS, NURSERY_PLANET_FS);
    this.nurseryPlanetU = getUniforms(gl, this.nurseryPlanetProg, nurseryBaseUniforms);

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

    // 4b. Galaxy AGN Jets & Radio Lobes VAO (optional extra buffer)
    this.hasGalJet = !!(
      this.galaxyData.jetCount > 0 &&
      this.galaxyData.jetPosArr &&
      this.galaxyData.jetPropsArr
    );
    if (this.hasGalJet) {
      this.galJetVAO = gl.createVertexArray();
      gl.bindVertexArray(this.galJetVAO);
      this._bindAttr(0, this.galaxyData.jetPosArr, 4);
      this._bindAttr(1, this.galaxyData.jetPropsArr, 4);
    }

    // 4c. Galaxy Extended NFW Dark Matter Halo & Sub-halos VAO (optional extra buffer)
    this.hasGalDm = !!(
      this.galaxyData.dmCount > 0 &&
      this.galaxyData.dmPosArr &&
      this.galaxyData.dmPropsArr
    );
    if (this.hasGalDm) {
      this.galDmVAO = gl.createVertexArray();
      gl.bindVertexArray(this.galDmVAO);
      this._bindAttr(0, this.galaxyData.dmPosArr, 4);
      this._bindAttr(1, this.galaxyData.dmPropsArr, 4);
    }

    // 5. Neighbor LOD Galaxy VAO
    this.lodVAO = gl.createVertexArray();
    gl.bindVertexArray(this.lodVAO);
    this._bindAttr(0, this.lodData.diskArr, 4);
    this._bindAttr(1, this.lodData.propsArr, 4);

    // 6. Star Nursery & Protoplanetary Disk VAOs
    if (this.nurseryData) {
      this.nurseryPartVAO = gl.createVertexArray();
      gl.bindVertexArray(this.nurseryPartVAO);
      this._bindAttr(0, this.nurseryData.pOrbitArr, 4);
      this._bindAttr(1, this.nurseryData.pCloudArr, 4);
      this._bindAttr(2, this.nurseryData.pPropsArr, 4);

      this.nurserySplatVAO = gl.createVertexArray();
      gl.bindVertexArray(this.nurserySplatVAO);
      this._bindAttr(0, this.nurseryData.sPosArr, 4);
      this._bindAttr(1, this.nurseryData.sCloudArr, 4);
      this._bindAttr(2, this.nurseryData.sPropsArr, 4);

      this.nurseryPlanetVAO = gl.createVertexArray();
      gl.bindVertexArray(this.nurseryPlanetVAO);
      this._bindAttr(0, this.nurseryData.bOrbitArr, 4);
      this._bindAttr(1, this.nurseryData.bStyleArr, 4);
      this._bindAttr(2, this.nurseryData.bColorArr, 4);
    }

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

  _buildNurseryModelMatrix(out, anchor, activeGalaxy, state, cameraEye) {
    getNurseryWorldPosition(anchor, activeGalaxy, state, this.nurseryWorldPos);
    const scale = this.nurseryData.diskWorldRadius * activeGalaxy.radiusScale;

    // Galaxy rotation R_g = Rz(gTz) * Rx(gTx) in Float64
    const gcx = Math.cos(activeGalaxy.tilt[0]);
    const gsx = Math.sin(activeGalaxy.tilt[0]);
    const gcz = Math.cos(activeGalaxy.tilt[1]);
    const gsz = Math.sin(activeGalaxy.tilt[1]);
    const g00 = gcz, g01 = -gsz * gcx, g02 = gsz * gsx;
    const g10 = gsz, g11 = gcz * gcx,  g12 = -gcz * gsx;
    const g20 = 0,   g21 = gsx,        g22 = gcx;

    // Local nursery rotation R_l = Rz(lTz) * Rx(lTx) in Float64
    const lcx = Math.cos(anchor.localTilt[0]);
    const lsx = Math.sin(anchor.localTilt[0]);
    const lcz = Math.cos(anchor.localTilt[1]);
    const lsz = Math.sin(anchor.localTilt[1]);
    const l00 = lcz, l01 = -lsz * lcx, l02 = lsz * lsx;
    const l10 = lsz, l11 = lcz * lcx,  l12 = -lcz * lsx;
    const l20 = 0,   l21 = lsx,        l22 = lcx;

    // Column-major out = (R_g * R_l) * scale
    out[0] = (g00 * l00 + g01 * l10 + g02 * l20) * scale;
    out[1] = (g10 * l00 + g11 * l10 + g12 * l20) * scale;
    out[2] = (g20 * l00 + g21 * l10 + g22 * l20) * scale;
    out[3] = 0;

    out[4] = (g00 * l01 + g01 * l11 + g02 * l21) * scale;
    out[5] = (g10 * l01 + g11 * l11 + g12 * l21) * scale;
    out[6] = (g20 * l01 + g21 * l11 + g22 * l21) * scale;
    out[7] = 0;

    out[8] = (g00 * l02 + g01 * l12 + g02 * l22) * scale;
    out[9] = (g10 * l02 + g11 * l12 + g12 * l22) * scale;
    out[10] = (g20 * l02 + g21 * l12 + g22 * l22) * scale;
    out[11] = 0;

    // Float64 camera-relative translation eliminates AU-scale jitter
    this.nurseryCamRel[0] = this.nurseryWorldPos[0] - cameraEye[0];
    this.nurseryCamRel[1] = this.nurseryWorldPos[1] - cameraEye[1];
    this.nurseryCamRel[2] = this.nurseryWorldPos[2] - cameraEye[2];
    out[12] = this.nurseryCamRel[0];
    out[13] = this.nurseryCamRel[1];
    out[14] = this.nurseryCamRel[2];
    out[15] = 1;
    return out;
  }

  _setGalaxyUniforms(prog, u, galaxy, camera, state, zoom, nurseryZoom, band) {
    const gl = this.gl;
    gl.useProgram(prog);
    gl.uniformMatrix4fv(u.u_viewProj, false, camera.viewProjRel);
    gl.uniformMatrix4fv(u.u_model, false, this.modelMat);
    gl.uniform3f(u.u_camPos, 0.0, 0.0, 0.0);
    gl.uniform1f(u.u_dpr, this.dpr);
    gl.uniform1f(u.u_u, state.u);
    gl.uniform1f(u.u_tGyr, state.tGyr);
    gl.uniform1f(u.u_zoom, zoom);
    gl.uniform1f(u.u_nurseryZoom, nurseryZoom);
    gl.uniform4fv(u.u_band, band);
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

  _setNurseryUniforms(prog, u, anchor, camera, state, zoom, nurseryZoom, elapsedSec, isActive, band) {
    const gl = this.gl;
    gl.useProgram(prog);
    gl.uniformMatrix4fv(u.u_viewProj, false, camera.viewProjRel);
    gl.uniformMatrix4fv(u.u_viewRel, false, camera.viewRel);
    gl.uniformMatrix4fv(u.u_model, false, this.nurseryModelMat);
    gl.uniform1f(u.u_dpr, this.dpr);
    gl.uniform1f(u.u_u, state.u);
    gl.uniform1f(u.u_tGyr, state.tGyr);
    gl.uniform1f(u.u_timeSec, elapsedSec);
    gl.uniform1f(u.u_zoom, zoom);
    gl.uniform1f(u.u_nurseryZoom, nurseryZoom);
    gl.uniform4fv(u.u_band, band);
    gl.uniform1f(u.u_aspectHeight, this.height);
    gl.uniform1f(u.u_tCollapse, anchor.tCollapse);
    gl.uniform1f(u.u_tIgnite, anchor.tIgnite);
    gl.uniform1f(u.u_tGaps, anchor.tGaps);
    gl.uniform1f(u.u_tMature, anchor.tMature);
    gl.uniform1f(u.u_isActiveNursery, isActive);
  }

  render(camera, state, activeGalaxy, activeNursery, elapsedSec, bandWeights = DEFAULT_BAND, postParams = null) {
    const gl = this.gl;
    const zoom = camera.zoomFactor;
    const nurseryZoom = camera.nurseryZoomFactor;

    // Safely extract and normalize telescope band weights [wOpt, wIR, wXR, wDM]
    const bSrc = bandWeights || DEFAULT_BAND;
    const rawOpt = Number.isFinite(bSrc[0]) ? Math.max(0, bSrc[0]) : 1;
    const rawIR = Number.isFinite(bSrc[1]) ? Math.max(0, bSrc[1]) : 0;
    const rawXR = Number.isFinite(bSrc[2]) ? Math.max(0, bSrc[2]) : 0;
    const rawDM = Number.isFinite(bSrc[3]) ? Math.max(0, bSrc[3]) : 0;
    const bSum = rawOpt + rawIR + rawXR + rawDM;
    const band = this._bandBuf;
    if (bSum > 1e-6) {
      band[0] = rawOpt / bSum;
      band[1] = rawIR / bSum;
      band[2] = rawXR / bSum;
      band[3] = rawDM / bSum;
    } else {
      band[0] = 1;
      band[1] = 0;
      band[2] = 0;
      band[3] = 0;
    }
    const wOpt = band[0];
    const wIR = band[1];
    const wXR = band[2];
    const wDM = band[3];

    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);

    // 1. Render scene into offscreen HDR FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneRT.fbo);
    gl.viewport(0, 0, this.width, this.height);
    gl.disable(gl.BLEND);

    // Pass A: Ray-directed Big Bang plasma / CMB / Deep-space background
    gl.useProgram(this.bgProg);
    gl.bindVertexArray(this.emptyVAO);
    gl.uniformMatrix4fv(this.bgU.u_invViewProj, false, camera.skyInvViewProj);
    gl.uniform2f(this.bgU.u_resolution, this.width, this.height);
    gl.uniform1f(this.bgU.u_u, state.u);
    gl.uniform1f(this.bgU.u_timeSec, elapsedSec);
    gl.uniform1f(this.bgU.u_zoom, zoom);
    gl.uniform1f(this.bgU.u_nurseryZoom, nurseryZoom);
    gl.uniform4fv(this.bgU.u_band, band);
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
    gl.uniform1f(this.gasU.u_nurseryZoom, nurseryZoom);
    gl.uniform4fv(this.gasU.u_band, band);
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
    gl.uniform1f(this.webU.u_nurseryZoom, nurseryZoom);
    gl.uniform4fv(this.webU.u_band, band);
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
      gl.uniform1f(this.lodU.u_u, state.u);
      gl.uniform1f(this.lodU.u_tGyr, state.tGyr);
      gl.uniform1f(this.lodU.u_aspectHeight, this.height);
      gl.uniform1f(this.lodU.u_fade, lodFade);
      gl.uniform1f(this.lodU.u_nurseryZoom, nurseryZoom);
      gl.uniform4fv(this.lodU.u_band, band);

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

    // Pass E: High-resolution Active Single Galaxy (65k stars + 2.8k dust & nebulae + AGN jets + DM halo)
    if (zoom > 0.16 && (state.u > 0.04 || wDM > 0.05)) {
      const activePos = getGalaxyWorldPosition(activeGalaxy, state.aVis, state.webGrowth);
      const galScale = 0.56 * activeGalaxy.radiusScale;
      // Camera-relative Float64 subtraction eliminates float jitter deep inside spiral arms
      this.galCamRel[0] = activePos[0] - camera.eye[0];
      this.galCamRel[1] = activePos[1] - camera.eye[1];
      this.galCamRel[2] = activePos[2] - camera.eye[2];
      buildModelMatrix(
        this.modelMat,
        this.galCamRel,
        galScale,
        activeGalaxy.tilt[0],
        activeGalaxy.tilt[1]
      );

      // E1: Absorptive Dark Dust Lanes (alpha blend behind additive stars; Optical only)
      if (state.tGyr > 1.75 && wOpt >= 0.01) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        this._setGalaxyUniforms(this.galDustProg, this.galDustU, activeGalaxy, camera, state, zoom, nurseryZoom, band);
        gl.uniform1f(this.galDustU.u_mode, 0.0);
        gl.bindVertexArray(this.galSplatVAO);
        gl.drawArrays(gl.POINTS, 0, this.galaxyData.splatCount);
      }

      // E2: Volumetric H-alpha / Blue spiral gas / IR PAH dust / X-Ray corona / AGN glow (additive)
      gl.blendFunc(gl.ONE, gl.ONE);
      this._setGalaxyUniforms(this.galSplatAddProg, this.galSplatAddU, activeGalaxy, camera, state, zoom, nurseryZoom, band);
      gl.uniform1f(this.galSplatAddU.u_mode, 1.0);
      gl.bindVertexArray(this.galSplatVAO);
      gl.drawArrays(gl.POINTS, 0, this.galaxyData.splatCount);

      // E3: 65,000 Galaxy Stars (additive)
      this._setGalaxyUniforms(this.galStarProg, this.galStarU, activeGalaxy, camera, state, zoom, nurseryZoom, band);
      gl.bindVertexArray(this.galStarVAO);
      gl.drawArrays(gl.POINTS, 0, this.galaxyData.starCount);

      // E4: Bipolar relativistic AGN jets, synchrotron radio lobes, bow-shock hotspots (additive)
      if (this.hasGalJet && wXR > 0.004) {
        gl.useProgram(this.galJetProg);
        gl.bindVertexArray(this.galJetVAO);
        gl.uniformMatrix4fv(this.galJetU.u_viewProj, false, camera.viewProjRel);
        gl.uniformMatrix4fv(this.galJetU.u_model, false, this.modelMat);
        gl.uniform3f(this.galJetU.u_camPos, 0.0, 0.0, 0.0);
        gl.uniform1f(this.galJetU.u_dpr, this.dpr);
        gl.uniform1f(this.galJetU.u_u, state.u);
        gl.uniform1f(this.galJetU.u_tGyr, state.tGyr);
        gl.uniform1f(this.galJetU.u_zoom, zoom);
        gl.uniform1f(this.galJetU.u_nurseryZoom, nurseryZoom);
        gl.uniform4fv(this.galJetU.u_band, band);
        gl.uniform1f(this.galJetU.u_aspectHeight, this.height);
        gl.uniform1f(this.galJetU.u_agnStrength, activeGalaxy.agnStrength);
        gl.drawArrays(gl.POINTS, 0, this.galaxyData.jetCount);
      }

      // E5: Extended triaxial NFW dark matter halo + 16 orbiting sub-halo wells (additive)
      if (this.hasGalDm && wDM > 0.004) {
        gl.useProgram(this.galDmProg);
        gl.bindVertexArray(this.galDmVAO);
        gl.uniformMatrix4fv(this.galDmU.u_viewProj, false, camera.viewProjRel);
        gl.uniformMatrix4fv(this.galDmU.u_model, false, this.modelMat);
        gl.uniform3f(this.galDmU.u_camPos, 0.0, 0.0, 0.0);
        gl.uniform1f(this.galDmU.u_dpr, this.dpr);
        gl.uniform1f(this.galDmU.u_u, state.u);
        gl.uniform1f(this.galDmU.u_tGyr, state.tGyr);
        gl.uniform1f(this.galDmU.u_zoom, zoom);
        gl.uniform1f(this.galDmU.u_nurseryZoom, nurseryZoom);
        gl.uniform4fv(this.galDmU.u_band, band);
        gl.uniform1f(this.galDmU.u_aspectHeight, this.height);
        gl.drawArrays(gl.POINTS, 0, this.galaxyData.dmCount);
      }
    }

    // Pass F: Star Nursery & Protoplanetary Disk System
    if (zoom > 0.25 && (state.u > 0.04 || (state.u > 0.02 && wDM > 0.05)) && this.nurseryData) {
      // Subtle emissive H II outer clouds for non-selected spiral-arm nursery reticles
      if (nurseryZoom < 0.45 && this.nurseryData.anchors) {
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.bindVertexArray(this.nurserySplatVAO);
        for (const anchor of this.nurseryData.anchors) {
          if (activeNursery && anchor.id === activeNursery.id) continue;
          this._buildNurseryModelMatrix(this.nurseryModelMat, anchor, activeGalaxy, state, camera.eye);
          this._setNurseryUniforms(
            this.nurserySplatAddProg, this.nurserySplatAddU,
            anchor, camera, state, zoom, nurseryZoom, elapsedSec, 0.0, band
          );
          gl.uniform1f(this.nurserySplatAddU.u_mode, 1.0);
          gl.drawArrays(gl.POINTS, 0, this.nurseryData.splatCount);
        }
      }

      if (activeNursery) {
        this._buildNurseryModelMatrix(this.nurseryModelMat, activeNursery, activeGalaxy, state, camera.eye);

        // F1: Absorptive dark Bok-globule molecular dust pillars & disk midplane dust lane
        const dustExt = Math.max(0, 1.0 - wIR * 0.96 - wXR * 0.94 - wDM * 0.98);
        if (dustExt >= 0.005) {
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          this._setNurseryUniforms(
            this.nurseryDustProg, this.nurseryDustU,
            activeNursery, camera, state, zoom, nurseryZoom, elapsedSec, 1.0, band
          );
          gl.uniform1f(this.nurseryDustU.u_mode, 0.0);
          gl.bindVertexArray(this.nurserySplatVAO);
          gl.drawArrays(gl.POINTS, 0, this.nurseryData.splatCount);
        }

        // F2: Emissive H II outer clouds, warm pre-stellar core/disk haze, IR/XR glowing dust, and star corona
        gl.blendFunc(gl.ONE, gl.ONE);
        this._setNurseryUniforms(
          this.nurserySplatAddProg, this.nurserySplatAddU,
          activeNursery, camera, state, zoom, nurseryZoom, elapsedSec, 1.0, band
        );
        gl.uniform1f(this.nurserySplatAddU.u_mode, 1.0);
        gl.bindVertexArray(this.nurserySplatVAO);
        gl.drawArrays(gl.POINTS, 0, this.nurseryData.splatCount);

        // F3: 42,000 Nursery Particles (disk, orbital rings, HH jets, outer cluster, DM stream)
        this._setNurseryUniforms(
          this.nurseryPartProg, this.nurseryPartU,
          activeNursery, camera, state, zoom, nurseryZoom, elapsedSec, 1.0, band
        );
        gl.bindVertexArray(this.nurseryPartVAO);
        gl.drawArrays(gl.POINTS, 0, this.nurseryData.particleCount);

        // F4: Central G-type star photosphere (additive) & 7 sunlit 3D planets (alpha-occluding)
        if (nurseryZoom > 0.15 && state.tGyr > 8.65 && wDM <= 0.99) {
          this._setNurseryUniforms(
            this.nurseryPlanetProg, this.nurseryPlanetU,
            activeNursery, camera, state, zoom, nurseryZoom, elapsedSec, 1.0, band
          );
          gl.bindVertexArray(this.nurseryPlanetVAO);
          // Index 0 = Sun photosphere (additive so it never punches a darker circle on its corona)
          gl.blendFunc(gl.ONE, gl.ONE);
          gl.drawArrays(gl.POINTS, 0, 1);
          // Indices 1..N-1 = 7 sunlit planets (alpha-blended so night sides occlude background rings/stars)
          if (this.nurseryData.bodyCount > 1) {
            gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            gl.drawArrays(gl.POINTS, 1, this.nurseryData.bodyCount - 1);
          }
        }
      }
    }

    // 2. Multi-Octave HDR Bloom Pyramid
    const galThresh = zoom > 0.5 ? 0.92 : 0.72;
    const defaultThreshold = galThresh + (1.06 - galThresh) * nurseryZoom;
    const galBloom = zoom > 0.5 ? 0.36 : 0.56;
    const defaultBloomStrength = galBloom + (0.27 - galBloom) * nurseryZoom;
    const galExp = zoom > 0.5 ? 1.02 : 1.08;
    const defaultExposure = galExp + (1.00 - galExp) * nurseryZoom;
    const threshold = postParams?.bloomThreshold ?? defaultThreshold;
    const bloomStrength = postParams?.bloomStrength ?? defaultBloomStrength;
    const exposure = postParams?.exposure ?? defaultExposure;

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
    gl.uniform1f(this.bloomPreU.u_threshold, threshold);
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
    gl.uniform1f(this.compU.u_bloomStrength, bloomStrength);
    gl.uniform1f(this.compU.u_exposure, exposure);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindVertexArray(null);
  }
}
