import { BLEND_MODES, EFFECT_IDS } from '../core/defaults';
import type { EngineSettings, Layer } from '../core/types';
import { FramebufferManager, type RenderTarget } from './FramebufferManager';
import { ShaderManager } from './ShaderManager';
import { curveToLut } from './shaders';
import { TextureManager } from './TextureManager';

const MAX_HISTORY = 8;
const FLOW_DISPLAY_INDEX = { off: 0, color: 1, magnitude: 2, vectors: 3 } as const;

export class WebGLRenderer {
  readonly backend = 'webgl2' as const;
  readonly gl: WebGL2RenderingContext;
  shaders: ShaderManager;
  textures: TextureManager;
  fbos: FramebufferManager;

  private canvas: HTMLCanvasElement;
  private contextLost = false;
  private onContextLost?: () => void;
  private onContextRestored?: () => void;

  private inputTex: WebGLTexture;
  private lastSrcW = 0;
  private lastSrcH = 0;
  private history: RenderTarget[] = [];
  private diffRing: RenderTarget[] = [];
  private maskRing: RenderTarget[] = [];
  private bgRing: RenderTarget[] = [];
  private temporalRing: RenderTarget[] = [];
  private flowRing: RenderTarget[] = [];
  private head = 0;
  private frameIndex = 0;

  private bgMean: RenderTarget = null!;
  private bgVar: RenderTarget = null!;
  private bgMeanTmp: RenderTarget = null!;
  private bgVarTmp: RenderTarget = null!;
  private bgTarget: RenderTarget = null!;
  private bgInitialized = false;
  private resetBgRequested = false;

  private diffTarget: RenderTarget = null!;
  private maskTarget: RenderTarget = null!;
  private temporalA: RenderTarget = null!;
  private temporalB: RenderTarget = null!;
  private compA: RenderTarget = null!;
  private compB: RenderTarget = null!;
  private effectsTarget: RenderTarget = null!;
  private glowA: RenderTarget = null!;
  private glowB: RenderTarget = null!;

  private flowPrev: RenderTarget = null!;
  private flowCur: RenderTarget = null!;
  private flowGrad: RenderTarget = null!;
  private flowA: RenderTarget = null!;
  private flowB: RenderTarget = null!;
  private maskRead: RenderTarget = null!;

  private curveTexR: WebGLTexture;
  private curveTexG: WebGLTexture;
  private curveTexB: WebGLTexture;
  private curveHash = '';
  private neutralFlowTex: WebGLTexture;

  constructor(
    canvas: HTMLCanvasElement,
    hooks?: { onContextLost?: () => void; onContextRestored?: () => void },
  ) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) throw new Error('WebGL2 is not supported on this device');
    this.canvas = canvas;
    this.gl = gl;
    this.shaders = new ShaderManager(gl);
    this.textures = new TextureManager(gl);
    this.fbos = new FramebufferManager(gl, this.textures);
    this.onContextLost = hooks?.onContextLost;
    this.onContextRestored = hooks?.onContextRestored;

    canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    this.inputTex = this.textures.create(2, 2);
    this.curveTexR = this.textures.create(256, 1, { nearest: true, data: curveToLut([0, 0.25, 0.5, 0.75, 1]) });
    this.curveTexG = this.curveTexR;
    this.curveTexB = this.curveTexR;
    const neutral = new Uint8Array(4);
    neutral[0] = 128; neutral[1] = 128; neutral[2] = 255; neutral[3] = 255;
    this.neutralFlowTex = this.textures.create(1, 1, { data: neutral });
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.onContextLost?.();
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.releaseTargets();
    this.shaders.dispose();
    this.textures.dispose();
    this.shaders = new ShaderManager(this.gl);
    this.textures = new TextureManager(this.gl);
    this.fbos = new FramebufferManager(this.gl, this.textures);
    this.inputTex = this.textures.create(2, 2);
    this.lastSrcW = 0; this.lastSrcH = 0;
    this.curveHash = '';
    this.curveTexR = this.textures.create(256, 1, { nearest: true, data: curveToLut([0, 0.25, 0.5, 0.75, 1]) });
    this.curveTexG = this.curveTexR;
    this.curveTexB = this.curveTexR;
    const neutral = new Uint8Array([128, 128, 255, 255]);
    this.neutralFlowTex = this.textures.create(1, 1, { data: neutral });
    this.bgInitialized = false;
    this.onContextRestored?.();
  };

  isContextLost(): boolean { return this.contextLost || this.gl.isContextLost(); }
  validateShaders(): { ok: boolean; errors: string[] } { return this.shaders.validateAll(); }
  resetBackground(): void { this.resetBgRequested = true; }

  private releaseTargets(): void {
    this.fbos.dispose();
    this.history = []; this.diffRing = []; this.maskRing = [];
    this.bgRing = []; this.temporalRing = []; this.flowRing = [];
    this.bgMean = this.bgVar = this.bgMeanTmp = this.bgVarTmp = this.bgTarget = null!;
    this.diffTarget = this.maskTarget = this.temporalA = this.temporalB = null!;
    this.compA = this.compB = this.effectsTarget = this.glowA = this.glowB = null!;
    this.flowPrev = this.flowCur = this.flowGrad = this.flowA = this.flowB = null!;
    this.maskRead = null!;
  }

  private draw(target: RenderTarget | null, w: number, h: number): void {
    this.fbos.bind(target, w, h);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }

  private ensureTargets(w: number, h: number, settings: EngineSettings, layers: Layer[]): void {
    if (this.history.length !== MAX_HISTORY || this.history[0]?.width !== w || this.history[0]?.height !== h) {
      for (const t of this.history) this.fbos.delete(t);
      for (const t of this.diffRing) this.fbos.delete(t);
      for (const t of this.maskRing) this.fbos.delete(t);
      for (const t of this.bgRing) this.fbos.delete(t);
      for (const t of this.temporalRing) this.fbos.delete(t);
      for (const t of this.flowRing) this.fbos.delete(t);
      this.history = Array.from({ length: MAX_HISTORY }, () => this.fbos.create(w, h));
      this.diffRing = Array.from({ length: MAX_HISTORY }, () => this.fbos.create(w, h));
      this.maskRing = Array.from({ length: MAX_HISTORY }, () => this.fbos.create(w, h));
      this.bgRing = []; this.temporalRing = []; this.flowRing = [];
      this.head = 0;
      this.bgInitialized = false;
    }
    const needBgRing = layers.some((l) => l.enabled && l.delay > 0 && l.source === 'background');
    const needTemporalRing = layers.some((l) => l.enabled && l.delay > 0 && l.source === 'temporal');
    const needFlowRing = layers.some((l) => l.enabled && l.delay > 0 && l.source === 'flow');
    if (needBgRing && !this.bgRing.length) this.bgRing = Array.from({ length: MAX_HISTORY }, () => this.fbos.create(w, h));
    if (!needBgRing && this.bgRing.length) { for (const t of this.bgRing) this.fbos.delete(t); this.bgRing = []; }
    if (needTemporalRing && !this.temporalRing.length) this.temporalRing = Array.from({ length: MAX_HISTORY }, () => this.fbos.create(w, h));
    if (!needTemporalRing && this.temporalRing.length) { for (const t of this.temporalRing) this.fbos.delete(t); this.temporalRing = []; }
    const fs = Math.max(2, Math.min(12, Math.round(settings.flowScale)));
    const fw = Math.max(24, Math.round(w / fs));
    const fh = Math.max(24, Math.round(h / fs));
    if (needFlowRing && (!this.flowRing.length || this.flowRing[0].width !== fw)) {
      for (const t of this.flowRing) this.fbos.delete(t);
      this.flowRing = Array.from({ length: MAX_HISTORY }, () => this.fbos.create(fw, fh));
    }
    if (!needFlowRing && this.flowRing.length) { for (const t of this.flowRing) this.fbos.delete(t); this.flowRing = []; }
    this.bgTarget = this.fbos.ensure(this.bgTarget, w, h);
    this.bgMean = this.fbos.ensure(this.bgMean, w, h);
    this.bgVar = this.fbos.ensure(this.bgVar, w, h);
    this.bgMeanTmp = this.fbos.ensure(this.bgMeanTmp, w, h);
    this.bgVarTmp = this.fbos.ensure(this.bgVarTmp, w, h);
    this.temporalA = this.fbos.ensure(this.temporalA, w, h);
    this.temporalB = this.fbos.ensure(this.temporalB, w, h);
    this.compA = this.fbos.ensure(this.compA, w, h);
    this.compB = this.fbos.ensure(this.compB, w, h);
    this.effectsTarget = this.fbos.ensure(this.effectsTarget, w, h);
    const gw = Math.max(32, Math.round(w / 2));
    const gh = Math.max(32, Math.round(h / 2));
    this.glowA = this.fbos.ensure(this.glowA, gw, gh);
    this.glowB = this.fbos.ensure(this.glowB, gw, gh);
    this.flowPrev = this.fbos.ensure(this.flowPrev, fw, fh);
    this.flowCur = this.fbos.ensure(this.flowCur, fw, fh);
    this.flowGrad = this.fbos.ensure(this.flowGrad, fw, fh);
    this.flowA = this.fbos.ensure(this.flowA, fw, fh);
    this.flowB = this.fbos.ensure(this.flowB, fw, fh);
  }

  private ensureCurves(settings: EngineSettings): void {
    const hash = `${settings.curveRed.join(',')}|${settings.curveGreen.join(',')}|${settings.curveBlue.join(',')}`;
    if (hash === this.curveHash) return;
    this.curveHash = hash;
    if (this.curveTexR) this.textures.delete(this.curveTexR);
    if (this.curveTexG !== this.curveTexR) this.textures.delete(this.curveTexG);
    if (this.curveTexB !== this.curveTexR && this.curveTexB !== this.curveTexG) this.textures.delete(this.curveTexB);
    this.curveTexR = this.textures.create(256, 1, { nearest: true, data: curveToLut(settings.curveRed) });
    this.curveTexG = this.textures.create(256, 1, { nearest: true, data: curveToLut(settings.curveGreen) });
    this.curveTexB = this.textures.create(256, 1, { nearest: true, data: curveToLut(settings.curveBlue) });
  }

  private clearTarget(t: RenderTarget, r: number, g: number, b: number, a = 1): void {
    this.fbos.bind(t, t.width, t.height);
    this.gl.clearColor(r, g, b, a);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
  }

  /** Read downsampled motion mask for region analysis (only when enabled). */
  readMaskGrid(gridW = 64, gridH = 48): Uint8Array | null {
    if (this.isContextLost() || !this.maskTarget) return null;
    this.maskRead = this.fbos.ensure(this.maskRead, gridW, gridH);
    const info = this.shaders.use('copy');
    this.shaders.tex(info, 'uTex', 0, this.maskTarget.texture);
    this.draw(this.maskRead, gridW, gridH);
    const pixels = new Uint8Array(gridW * gridH * 4);
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.maskRead.fbo);
    this.gl.readPixels(0, 0, gridW, gridH, this.gl.RGBA, this.gl.UNSIGNED_BYTE, pixels);
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
    return pixels;
  }

  render(
    source: HTMLVideoElement | HTMLCanvasElement,
    settings: EngineSettings,
    layers: Layer[],
    timeSec: number,
  ): void {
    if (this.isContextLost()) return;
    const srcW = (source instanceof HTMLVideoElement ? source.videoWidth : source.width) || 0;
    const srcH = (source instanceof HTMLVideoElement ? source.videoHeight : source.height) || 0;
    if (srcW < 2 || srcH < 2) return;

    if (srcW !== this.lastSrcW || srcH !== this.lastSrcH) {
      this.textures.delete(this.inputTex);
      this.inputTex = this.textures.create(srcW, srcH);
      this.lastSrcW = srcW;
      this.lastSrcH = srcH;
    }
    this.textures.upload(source, this.inputTex, srcW, srcH);

    const w = this.canvas.width;
    const h = this.canvas.height;
    if (w < 2 || h < 2) return;
    this.ensureTargets(w, h, settings, layers);
    this.ensureCurves(settings);

    const { gl, shaders: sh } = this;
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    const depth = Math.min(MAX_HISTORY, Math.max(2, Math.round(settings.historyDepth)));
    const slot = (offset: number): number =>
      ((this.head - offset) % depth + depth) % depth;
    const at = (offset: number): RenderTarget => this.history[slot(offset)];
    const sourceDelay = Math.min(depth - 1, Math.max(0, Math.round(settings.frameDelay)));
    const sample = (layerDelay: number): number =>
      Math.min(depth - 1, sourceDelay + Math.min(depth - 1, Math.max(0, Math.round(layerDelay))));
    const cur = at(sourceDelay);
    const prevCur = at(Math.min(depth - 1, sourceDelay + 1));

    // 1. Input / mirror -> current history frame
    let info = sh.use('input');
    sh.tex(info, 'uTex', 0, this.inputTex);
    sh.f1(info, 'uMirror', settings.mirror ? 1 : 0);
    this.draw(this.history[this.head], w, h);

    // 2. Frame differencing -> current diff ring slot
    this.diffTarget = this.diffRing[this.head];
    info = sh.use('diff');
    sh.tex(info, 'uCur', 0, cur.texture);
    sh.tex(info, 'uPrev', 1, prevCur.texture);
    sh.f2(info, 'uTexel', 1 / w, 1 / h);
    sh.f1(info, 'uSensitivity', settings.diffSensitivity);
    sh.f1(info, 'uThreshold', settings.diffThreshold);
    sh.f1(info, 'uNoise', settings.diffNoiseReduction);
    sh.f1(info, 'uNormalize', settings.diffNormalize ? 1 : 0);
    this.draw(this.diffTarget, w, h);

    // 3. Adaptive Gaussian background model (mean + variance)
    const needBg = settings.processingMode === 'background' || layers.some((l) => l.enabled && l.source === 'background');
    if (needBg) {
      if (!this.bgInitialized || this.resetBgRequested) {
        info = sh.use('copy');
        sh.tex(info, 'uTex', 0, cur.texture);
        this.draw(this.bgMean, w, h);
        this.clearTarget(this.bgVar, 0.02, 0.02, 0.02);
        this.bgInitialized = true;
        this.resetBgRequested = false;
      } else {
        info = sh.use('bgUpdateMean');
        sh.tex(info, 'uMean', 0, this.bgMean.texture);
        sh.tex(info, 'uCur', 1, cur.texture);
        sh.f1(info, 'uAlpha', settings.bgLearningRate);
        sh.f1(info, 'uShadow', settings.bgShadowHandling ? 1 : 0);
        this.draw(this.bgMeanTmp, w, h);

        info = sh.use('bgUpdateVar');
        sh.tex(info, 'uMean', 0, this.bgMeanTmp.texture);
        sh.tex(info, 'uVar', 1, this.bgVar.texture);
        sh.tex(info, 'uCur', 2, cur.texture);
        sh.f1(info, 'uAlpha', settings.bgLearningRate);
        this.draw(this.bgVarTmp, w, h);

        const tm = this.bgMean; this.bgMean = this.bgMeanTmp; this.bgMeanTmp = tm;
        const tv = this.bgVar; this.bgVar = this.bgVarTmp; this.bgVarTmp = tv;
      }
      info = sh.use('bgSubtract');
      sh.tex(info, 'uCur', 0, cur.texture);
      sh.tex(info, 'uMean', 1, this.bgMean.texture);
      sh.tex(info, 'uVar', 2, this.bgVar.texture);
      sh.f2(info, 'uTexel', 1 / w, 1 / h);
      sh.f1(info, 'uSensitivity', settings.bgSensitivity);
      sh.f1(info, 'uShadow', settings.bgShadowHandling ? 1 : 0);
      sh.f1(info, 'uNoiseRemove', settings.bgNoiseRemoval);
      this.draw(this.bgTarget, w, h);
    } else {
      info = sh.use('copy');
      sh.tex(info, 'uTex', 0, this.diffTarget.texture);
      this.draw(this.bgTarget, w, h);
    }

    // 4. Motion mask -> current mask ring slot
    this.maskTarget = this.maskRing[this.head];
    const maskInput = settings.processingMode === 'background' ? this.bgTarget.texture : this.diffTarget.texture;
    info = sh.use('mask');
    sh.tex(info, 'uSource', 0, maskInput);
    sh.f2(info, 'uTexel', 1 / w, 1 / h);
    sh.i1(info, 'uMode', ['binary', 'grayscale', 'inverted', 'soft'].indexOf(settings.maskMode));
    sh.f1(info, 'uThreshold', settings.maskThreshold);
    sh.f1(info, 'uSmoothing', settings.maskSmoothing);
    this.draw(this.maskTarget, w, h);

    // 5. Temporal accumulation
    const temporalSrc = settings.processingMode === 'passthrough'
      ? cur.texture
      : this.diffTarget.texture;
    info = sh.use('temporal');
    sh.tex(info, 'uCur', 0, temporalSrc);
    sh.tex(info, 'uPrev', 1, this.temporalA.texture);
    sh.f2(info, 'uTexel', 1 / w, 1 / h);
    sh.f1(info, 'uDecay', settings.temporalDecay);
    sh.f1(info, 'uTrails', Math.max(settings.trailsAmount, settings.effects.trails));
    sh.f1(info, 'uFeedback', Math.max(settings.feedbackAmount, settings.effects.temporalFeedback));
    sh.f1(info, 'uBlend', settings.temporalBlend);
    this.draw(this.temporalB, w, h);
    const tmpT = this.temporalA; this.temporalA = this.temporalB; this.temporalB = tmpT;

    // 6. Dense Horn-Schunck optical flow (low resolution, iterative Jacobi)
    const fx = settings.effects;
    const needFlow = settings.processingMode === 'flow'
      || settings.flowDisplay !== 'off'
      || layers.some((l) => l.enabled && l.source === 'flow')
      || fx.rgbMotion > 0.01 || fx.temporalFeedback > 0.01 || fx.echo > 0.01;
    let flowTexture = this.neutralFlowTex;
    if (needFlow && this.flowA && this.flowB && this.flowPrev && this.flowCur && this.flowGrad) {
      const fw = this.flowA.width, fh = this.flowA.height;
      info = sh.use('copy');
      sh.tex(info, 'uTex', 0, prevCur.texture);
      this.draw(this.flowPrev, fw, fh);
      sh.tex(info, 'uTex', 0, cur.texture);
      this.draw(this.flowCur, fw, fh);

      info = sh.use('flowGradient');
      sh.tex(info, 'uPrev', 0, this.flowPrev.texture);
      sh.tex(info, 'uCur', 1, this.flowCur.texture);
      sh.f2(info, 'uTexel', 1 / fw, 1 / fh);
      this.draw(this.flowGrad, fw, fh);

      this.clearTarget(this.flowA, 0.5, 0.5, 0, 1);
      const iters = Math.max(2, Math.min(24, Math.round(settings.flowIterations)));
      const alpha = Math.max(0.02, settings.flowAlpha);
      let src = this.flowA, dst = this.flowB;
      info = sh.use('flowSolve');
      sh.tex(info, 'uGrad', 1, this.flowGrad.texture);
      sh.f2(info, 'uTexel', 1 / fw, 1 / fh);
      sh.f1(info, 'uAlpha', alpha);
      for (let i = 0; i < iters; i++) {
        sh.tex(info, 'uFlow', 0, src.texture);
        this.draw(dst, fw, fh);
        const t = src; src = dst; dst = t;
      }
      // src holds latest iteration
      flowTexture = src.texture;
      if (src === this.flowB) {
        info = sh.use('copy');
        sh.tex(info, 'uTex', 0, src.texture);
        this.draw(this.flowA, fw, fh);
        flowTexture = this.flowA.texture;
      }
    }

    // 7. Glow (separable Gaussian blur of motion mask)
    info = sh.use('blur');
    sh.tex(info, 'uTex', 0, this.maskTarget.texture);
    sh.f2(info, 'uTexel', 1 / this.glowA.width, 1 / this.glowA.height);
    sh.f2(info, 'uDirection', 1, 0);
    sh.f1(info, 'uRadius', settings.glowRadius);
    this.draw(this.glowA, this.glowA.width, this.glowA.height);
    sh.tex(info, 'uTex', 0, this.glowA.texture);
    sh.f2(info, 'uDirection', 0, 1);
    this.draw(this.glowB, this.glowB.width, this.glowB.height);

    // 8. Layer compositing — each layer samples its own delayed processor frame
    if (this.bgRing.length) {
      info = sh.use('copy');
      sh.tex(info, 'uTex', 0, this.bgTarget.texture);
      this.draw(this.bgRing[this.head], w, h);
    }
    if (this.temporalRing.length) {
      info = sh.use('copy');
      sh.tex(info, 'uTex', 0, this.temporalA.texture);
      this.draw(this.temporalRing[this.head], w, h);
    }
    if (this.flowRing.length) {
      info = sh.use('copy');
      sh.tex(info, 'uTex', 0, flowTexture);
      this.draw(this.flowRing[this.head], this.flowRing[this.head].width, this.flowRing[this.head].height);
    }
    this.clearTarget(this.compA, 0, 0, 0, 1);
    let compSrc = this.compA;
    let compDst = this.compB;
    for (const layer of layers) {
      if (!layer.enabled || layer.opacity <= 0.001) continue;
      const offset = sample(layer.delay);
      let tex: WebGLTexture;
      switch (layer.source) {
        case 'raw': tex = at(offset).texture; break;
        case 'difference': tex = this.diffRing[slot(offset)].texture; break;
        case 'mask': tex = this.maskRing[slot(offset)].texture; break;
        case 'background': tex = (this.bgRing.length ? this.bgRing[slot(offset)] : this.bgTarget).texture; break;
        case 'temporal': tex = (this.temporalRing.length ? this.temporalRing[slot(offset)] : this.temporalA).texture; break;
        case 'flow': tex = this.flowRing.length ? this.flowRing[slot(offset)].texture : flowTexture; break;
        default: tex = cur.texture;
      }
      info = sh.use('layer');
      sh.tex(info, 'uBase', 0, compSrc.texture);
      sh.tex(info, 'uSource', 1, tex);
      sh.tex(info, 'uMask', 2, this.maskTarget.texture);
      sh.f4(info, 'uTransform', layer.transform.x, layer.transform.y, layer.transform.scale, layer.transform.rotation);
      sh.f3(info, 'uRGB', layer.redIntensity, layer.greenIntensity, layer.blueIntensity);
      sh.f1(info, 'uOpacity', layer.opacity);
      sh.f1(info, 'uInvert', layer.invert);
      sh.f1(info, 'uBrightness', layer.brightness);
      sh.f1(info, 'uContrast', layer.contrast);
      sh.i1(info, 'uBlendMode', Math.max(0, BLEND_MODES.indexOf(layer.blendMode)));
      sh.f1(info, 'uNeon', layer.effects.neonMotion ?? 0);
      sh.f1(info, 'uOutline', layer.effects.outline ?? 0);
      sh.f1(info, 'uSilhouette', layer.effects.silhouette ?? 0);
      sh.f1(info, 'uRgbShift', (layer.effects.rgbMotion ?? 0) * 0.012);
      sh.f2(info, 'uTexel', 1 / w, 1 / h);
      this.draw(compDst, w, h);
      const t = compSrc; compSrc = compDst; compDst = t;
    }

    // 9. Motion effect stack
    const needEffects = EFFECT_IDS.some((id) => fx[id] > 0.001);
    if (needEffects) {
      info = sh.use('effects');
      sh.tex(info, 'uBase', 0, compSrc.texture);
      sh.tex(info, 'uMask', 1, this.maskTarget.texture);
      sh.tex(info, 'uGlow', 2, this.glowB.texture);
      sh.tex(info, 'uFlow', 3, flowTexture);
      sh.tex(info, 'uHistory1', 4, at(Math.min(depth - 1, sourceDelay + 1)).texture);
      sh.tex(info, 'uHistory2', 5, at(Math.min(depth - 1, sourceDelay + 2)).texture);
      sh.tex(info, 'uTemporal', 6, this.temporalA.texture);
      sh.f2(info, 'uTexel', 1 / w, 1 / h);
      sh.f1(info, 'uTime', timeSec);
      sh.f1(info, 'uGlow', fx.glow);
      sh.f1(info, 'uGlowIntensity', settings.glowIntensity);
      sh.f1(info, 'uTrails', fx.trails);
      sh.f1(info, 'uEcho', fx.echo);
      sh.f1(info, 'uGhosting', fx.ghosting);
      sh.f1(info, 'uMotionBlur', fx.motionBlur);
      sh.f1(info, 'uNeon', fx.neonMotion);
      sh.f1(info, 'uRgbMotion', fx.rgbMotion);
      sh.f1(info, 'uOutline', fx.outline);
      sh.f1(info, 'uSilhouette', fx.silhouette);
      sh.f1(info, 'uParticles', fx.particles);
      sh.f1(info, 'uParticleDensity', settings.particleDensity);
      sh.f1(info, 'uFeedback', fx.temporalFeedback);
      sh.f1(info, 'uOutlineThickness', settings.outlineThickness);
      this.draw(this.effectsTarget, w, h);
    } else {
      info = sh.use('copy');
      sh.tex(info, 'uTex', 0, compSrc.texture);
      this.draw(this.effectsTarget, w, h);
    }

    // 10. Final color processing & flow visualization -> canvas
    const cDelay = Math.min(depth - 1, sourceDelay + Math.max(0, Math.round(settings.channelDelay)));
    info = sh.use('color');
    sh.tex(info, 'uTex', 0, this.effectsTarget.texture);
    sh.tex(info, 'uCurveR', 1, this.curveTexR);
    sh.tex(info, 'uCurveG', 2, this.curveTexG);
    sh.tex(info, 'uCurveB', 3, this.curveTexB);
    sh.tex(info, 'uDelay', 4, at(cDelay).texture);
    sh.tex(info, 'uFlow', 5, flowTexture);
    sh.f2(info, 'uTexel', 1 / w, 1 / h);
    sh.f1(info, 'uInvert', settings.invert);
    sh.f1(info, 'uBrightness', settings.brightness);
    sh.f1(info, 'uContrast', settings.contrast);
    sh.f1(info, 'uExposure', settings.exposure);
    sh.f1(info, 'uGamma', settings.gamma);
    sh.f3(info, 'uLevelsBlack', settings.levelsBlack, settings.levelsBlack, settings.levelsBlack);
    sh.f3(info, 'uLevelsWhite', settings.levelsWhite, settings.levelsWhite, settings.levelsWhite);
    sh.f3(info, 'uLevelsGamma', settings.levelsGamma, settings.levelsGamma, settings.levelsGamma);
    sh.f1(info, 'uSaturation', settings.saturation);
    sh.f1(info, 'uHue', settings.hue);
    sh.mat3(info, 'uChannelMix', new Float32Array(settings.channelMix));
    sh.f2(info, 'uChannelOffset', settings.channelOffsetX, settings.channelOffsetY);
    sh.f1(info, 'uChannelSeparation', settings.channelSeparation);
    sh.f1(info, 'uRgbGhosting', settings.rgbGhosting);
    sh.i1(info, 'uFlowDisplay', FLOW_DISPLAY_INDEX[settings.flowDisplay]);
    sh.f1(info, 'uFlowGain', settings.flowGain);
    sh.f1(info, 'uTime', timeSec);
    this.draw(null, w, h);

    // Advance ring heads
    this.head = (this.head + 1) % depth;
    this.frameIndex++;
  }

  dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.releaseTargets();
    this.shaders.dispose();
    this.textures.dispose();
  }
}
