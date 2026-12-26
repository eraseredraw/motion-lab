import type { BlendMode, EngineSettings, Layer } from '../core/types';
import { curveToLut } from '../gl/shaders';

const MAX_W = 240;

function blendChannel(mode: BlendMode, b: number, s: number): number {
  switch (mode) {
    case 'normal': return s;
    case 'difference': return Math.abs(b - s);
    case 'exclusion': return b + s - 2 * b * s;
    case 'multiply': return b * s;
    case 'screen': return 1 - (1 - b) * (1 - s);
    case 'overlay': return b < 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s);
    case 'add': return b + s;
    case 'subtract': return b - s;
    case 'lighten': return Math.max(b, s);
    case 'darken': return Math.min(b, s);
    case 'maximum': return Math.max(b, s);
    case 'minimum': return Math.min(b, s);
  }
}

function clamp01(v: number): number { return v < 0 ? 0 : v > 1 ? 1 : v; }

interface FrameSnapshot {
  raw: Float32Array;
  diff: Float32Array;
  mask: Float32Array;
  bg: Float32Array;
  temporal: Float32Array;
  flow: Float32Array;
}

const SNAPSHOT_KEY = {
  raw: 'raw',
  difference: 'diff',
  mask: 'mask',
  background: 'bg',
  temporal: 'temporal',
  flow: 'flow',
} as const;

/** CPU fallback pipeline. Intentionally low-resolution; WebGL2 is the primary path. */
export class Canvas2DRenderer {
  readonly backend = 'canvas2d' as const;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private scratch: HTMLCanvasElement;
  private scratchCtx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private ring: FrameSnapshot[] = [];
  private temporal: Float32Array | null = null;
  private bgMean: Float32Array | null = null;
  private bgVar: Float32Array | null = null;
  private bgReady = false;
  private resetBg = false;
  private frame = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    if (!ctx) throw new Error('Canvas2D unavailable');
    this.ctx = ctx;
    this.scratch = document.createElement('canvas');
    const sctx = this.scratch.getContext('2d', { willReadFrequently: true });
    if (!sctx) throw new Error('Canvas2D scratch unavailable');
    this.scratchCtx = sctx;
  }

  resetBackground(): void { this.resetBg = true; }
  validateShaders(): { ok: boolean; errors: string[] } { return { ok: true, errors: [] }; }

  private ensure(w: number, h: number): void {
    const scale = Math.min(1, MAX_W / Math.max(1, w));
    const nw = Math.max(48, Math.round(w * scale));
    const nh = Math.max(48, Math.round(h * scale));
    if (nw === this.w && nh === this.h) return;
    this.w = nw; this.h = nh;
    this.canvas.width = nw; this.canvas.height = nh;
    this.scratch.width = nw; this.scratch.height = nh;
    this.ring = [];
    this.temporal = new Float32Array(nw * nh * 3);
    this.bgMean = new Float32Array(nw * nh * 3);
    this.bgVar = new Float32Array(nw * nh * 3).fill(0.02);
    this.bgReady = false;
  }

  render(
    source: HTMLVideoElement | HTMLCanvasElement,
    settings: EngineSettings,
    layers: Layer[],
  ): void {
    const sw = (source instanceof HTMLVideoElement ? source.videoWidth : source.width) || 0;
    const sh = (source instanceof HTMLVideoElement ? source.videoHeight : source.height) || 0;
    if (sw < 2 || sh < 2) return;
    this.ensure(sw, sh);
    const { w, h, ctx, scratchCtx } = this;
    const n = w * h;

    ctx.save();
    if (settings.mirror) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    ctx.drawImage(source, 0, 0, w, h);
    ctx.restore();
    const src = ctx.getImageData(0, 0, w, h).data;
    const cur = new Float32Array(n * 3);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      cur[i * 3] = src[p] / 255;
      cur[i * 3 + 1] = src[p + 1] / 255;
      cur[i * 3 + 2] = src[p + 2] / 255;
    }
    const depth = Math.min(8, Math.max(2, Math.round(settings.historyDepth)));
    const sourceDelay = Math.min(depth - 1, Math.max(0, Math.round(settings.frameDelay)));
    const idx = this.frame % depth;
    const slot = (offset: number): number => ((idx - offset) % depth + depth) % depth;
    const snapAt = (offset: number): FrameSnapshot | undefined => this.ring[slot(offset)];

    // Frame differencing against the delayed previous frame
    const diff = new Float32Array(n * 3);
    const prev = snapAt(sourceDelay + 1)?.raw ?? cur;
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      let r = Math.abs(cur[k] - prev[k]) * settings.diffSensitivity;
      let g = Math.abs(cur[k + 1] - prev[k + 1]) * settings.diffSensitivity;
      let b = Math.abs(cur[k + 2] - prev[k + 2]) * settings.diffSensitivity;
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (settings.diffNormalize) {
        const s = l > 0.001 ? Math.min(1 / Math.max(0.15, l), 6) : 0;
        const gate = clamp01((l - settings.diffThreshold) / 0.12);
        r = clamp01(r * s * gate); g = clamp01(g * s * gate); b = clamp01(b * s * gate);
      } else {
        r = clamp01((r - settings.diffThreshold) / 0.15);
        g = clamp01((g - settings.diffThreshold) / 0.15);
        b = clamp01((b - settings.diffThreshold) / 0.15);
      }
      diff[k] = r; diff[k + 1] = g; diff[k + 2] = b;
    }
    if (settings.diffNoiseReduction > 0.01) boxBlur(diff, w, h, settings.diffNoiseReduction > 0.5 ? 2 : 1);

    // Adaptive Gaussian background model
    const bg = new Float32Array(n * 3);
    const bgMask = new Float32Array(n);
    if (this.bgMean && this.bgVar) {
      if (!this.bgReady || this.resetBg) {
        this.bgMean.set(cur);
        this.bgVar.fill(0.02);
        this.bgReady = true;
        this.resetBg = false;
      }
      const alpha = settings.bgLearningRate;
      for (let i = 0; i < n; i++) {
        const k = i * 3;
        let maxZ = 0;
        let rate = alpha;
        for (let c = 0; c < 3; c++) {
          const z = Math.abs(cur[k + c] - this.bgMean[k + c]) / (Math.sqrt(this.bgVar[k + c]) * 2.5 + 0.045);
          maxZ = Math.max(maxZ, z);
        }
        const d = maxZ / Math.max(0.2, settings.bgSensitivity);
        rate *= maxZ > 0.4 ? 0.12 : 1;
        let fg = clamp01((d - 0.35) / 0.65);
        if (settings.bgShadowHandling) {
          const lc = 0.299 * cur[k] + 0.587 * cur[k + 1] + 0.114 * cur[k + 2];
          const lm = 0.299 * this.bgMean[k] + 0.587 * this.bgMean[k + 1] + 0.114 * this.bgMean[k + 2];
          const ratio = lc / Math.max(0.02, lm);
          if (ratio > 0.5 && ratio < 0.95) fg *= 0.15;
        }
        bgMask[i] = fg;
        for (let c = 0; c < 3; c++) {
          const delta = cur[k + c] - this.bgMean[k + c];
          this.bgVar[k + c] = clamp01((1 - alpha) * (this.bgVar[k + c] + alpha * delta * delta));
          this.bgMean[k + c] += rate * delta;
          bg[k + c] = cur[k + c] * fg;
        }
      }
    }

    // Mask
    const mask = new Float32Array(n);
    const maskSrc = settings.processingMode === 'background' ? bgMask : diff;
    for (let i = 0; i < n; i++) {
      const v = settings.processingMode === 'background' ? maskSrc[i] : 0.2126 * maskSrc[i * 3] + 0.7152 * maskSrc[i * 3 + 1] + 0.0722 * maskSrc[i * 3 + 2];
      const soft = clamp01((v - settings.maskThreshold) / 0.14);
      if (settings.maskMode === 'binary') mask[i] = v >= settings.maskThreshold ? 1 : 0;
      else if (settings.maskMode === 'grayscale') mask[i] = clamp01((v - settings.maskThreshold) / Math.max(0.05, 1 - settings.maskThreshold));
      else if (settings.maskMode === 'inverted') mask[i] = 1 - soft;
      else mask[i] = soft;
    }
    if (settings.maskSmoothing > 0.01) boxBlur1(mask, w, h, settings.maskSmoothing > 0.6 ? 2 : 1);

    // Temporal accumulation
    if (!this.temporal) this.temporal = new Float32Array(n * 3);
    const t = this.temporal;
    const tSrc = settings.processingMode === 'passthrough' ? cur : diff;
    for (let i = 0; i < n * 3; i++) {
      const trail = Math.max(tSrc[i], t[i] * settings.temporalDecay);
      const avg = tSrc[i] * (1 - settings.temporalBlend) + t[i] * settings.temporalBlend;
      t[i] = avg * (1 - settings.trailsAmount) + trail * settings.trailsAmount;
    }

    // Store this frame's processor outputs in the delay ring before compositing
    const snapshot: FrameSnapshot = { raw: cur, diff, mask, bg, temporal: t, flow: diff };
    this.ring[idx] = snapshot;

    // Layer compositing — each layer samples its own delayed processor frame
    const comp = new Float32Array(n * 3);
    const fx = settings.effects;
    for (const layer of layers) {
      if (!layer.enabled || layer.opacity <= 0.001) continue;
      const offset = Math.min(depth - 1, sourceDelay + Math.min(depth - 1, Math.max(0, Math.round(layer.delay))));
      const snap = snapAt(offset) ?? snapshot;
      const srcLayer: Float32Array = snap[SNAPSHOT_KEY[layer.source]];
      for (let i = 0; i < n; i++) {
        const k = i * 3;
        const sr = layer.source === 'mask' ? srcLayer[i] : srcLayer[k];
        const sg = layer.source === 'mask' ? srcLayer[i] : srcLayer[k + 1];
        const sb = layer.source === 'mask' ? srcLayer[i] : srcLayer[k + 2];
        let r = clamp01(((sr * layer.redIntensity - 0.5) * layer.contrast + 0.5 + layer.brightness));
        let g = clamp01(((sg * layer.greenIntensity - 0.5) * layer.contrast + 0.5 + layer.brightness));
        let b = clamp01(((sb * layer.blueIntensity - 0.5) * layer.contrast + 0.5 + layer.brightness));
        if (layer.invert > 0.5) { r = 1 - r; g = 1 - g; b = 1 - b; }
        if (layer.effects.silhouette) {
          r = r * (1 - layer.effects.silhouette) + mask[i] * 0.9 * layer.effects.silhouette;
          g = g * (1 - layer.effects.silhouette) + mask[i] * 0.95 * layer.effects.silhouette;
          b = b * (1 - layer.effects.silhouette) + mask[i] * layer.effects.silhouette;
        }
        comp[k] = comp[k] * (1 - layer.opacity) + blendChannel(layer.blendMode, comp[k], r) * layer.opacity;
        comp[k + 1] = comp[k + 1] * (1 - layer.opacity) + blendChannel(layer.blendMode, comp[k + 1], g) * layer.opacity;
        comp[k + 2] = comp[k + 2] * (1 - layer.opacity) + blendChannel(layer.blendMode, comp[k + 2], b) * layer.opacity;
      }
    }

    // Motion effects stack
    const glow = new Float32Array(n);
    glow.set(mask);
    if (fx.glow > 0.01 || fx.neonMotion > 0.01) boxBlur1(glow, w, h, 3);
    const blurMask = new Float32Array(n);
    blurMask.set(mask);
    boxBlur1(blurMask, w, h, 2);
    if (fx.glow > 0.01 || fx.neonMotion > 0.01 || fx.outline > 0.01 || fx.trails > 0.01
      || fx.echo > 0.01 || fx.motionBlur > 0.01 || fx.ghosting > 0.01 || fx.particles > 0.01) {
      const h1 = snapAt(Math.min(depth - 1, sourceDelay + 1))?.raw ?? cur;
      const h2 = snapAt(Math.min(depth - 1, sourceDelay + 2))?.raw ?? cur;
      for (let i = 0; i < n; i++) {
        const k = i * 3;
        for (let c = 0; c < 3; c++) {
          let v = comp[k + c];
          if (fx.motionBlur > 0.01) v = v * (1 - fx.motionBlur) + (h1[k + c] + h2[k + c] + v) / 3 * fx.motionBlur;
          if (fx.ghosting > 0.01) v = v * (1 - fx.ghosting * 0.5) + h1[k + c] * fx.ghosting * 0.5;
          if (fx.echo > 0.01) v += (h1[k + c] * 0.55 + h2[k + c] * 0.35) * fx.echo;
          if (fx.trails > 0.01) v = Math.max(v, t[k + c] * fx.trails);
          if (fx.glow > 0.01) v += glow[i] * fx.glow * settings.glowIntensity * (c === 1 ? 0.9 : 0.5);
          if (fx.neonMotion > 0.01) v += mask[i] * fx.neonMotion * (c === 0 ? 0.9 : c === 1 ? 0.4 : 0.8);
          comp[k + c] = clamp01(v);
        }
        if (fx.outline > 0.01) {
          const x = i % w, y = (i / w) | 0;
          const e = Math.abs(mask[i] - blurMask[Math.min(w - 1, x + 2) + y * w])
            + Math.abs(mask[i] - blurMask[x + Math.min(h - 1, y + 2) * w]);
          const edge = clamp01((e - 0.05) / 0.4) * fx.outline;
          comp[k] = comp[k] * (1 - edge) + 0.2 * edge;
          comp[k + 1] = comp[k + 1] * (1 - edge) + 1 * edge;
          comp[k + 2] = comp[k + 2] * (1 - edge) + 0.9 * edge;
        }
      }
    }

    // Color processing
    const lutR = curveToLut(settings.curveRed);
    const lutG = curveToLut(settings.curveGreen);
    const lutB = curveToLut(settings.curveBlue);
    const out = scratchCtx.createImageData(w, h);
    const d = out.data;
    const sep = settings.channelSeparation * w;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x, k = i * 3;
        const sx = (xx: number, yy: number): number => {
          const cx = Math.max(0, Math.min(w - 1, Math.round(xx + settings.channelOffsetX * w)));
          const cy = Math.max(0, Math.min(h - 1, Math.round(yy + settings.channelOffsetY * h)));
          return clamp01(comp[(cy * w + cx) * 3]);
        };
        let r = settings.channelSeparation > 0.0001 ? sx(x + sep, y) : comp[k];
        let g = comp[k + 1];
        let b = settings.channelSeparation > 0.0001 ? sx(x - sep, y) : comp[k + 2];
        r *= Math.pow(2, settings.exposure) * settings.redIntensity;
        g *= Math.pow(2, settings.exposure) * settings.greenIntensity;
        b *= Math.pow(2, settings.exposure) * settings.blueIntensity;
        r = clamp01((r - settings.levelsBlack) / Math.max(0.001, settings.levelsWhite - settings.levelsBlack));
        g = clamp01((g - settings.levelsBlack) / Math.max(0.001, settings.levelsWhite - settings.levelsBlack));
        b = clamp01((b - settings.levelsBlack) / Math.max(0.001, settings.levelsWhite - settings.levelsBlack));
        r = Math.pow(r, 1 / Math.max(0.05, settings.levelsGamma * settings.gamma));
        g = Math.pow(g, 1 / Math.max(0.05, settings.levelsGamma * settings.gamma));
        b = Math.pow(b, 1 / Math.max(0.05, settings.levelsGamma * settings.gamma));
        r = (r - 0.5) * settings.contrast + 0.5 + settings.brightness;
        g = (g - 0.5) * settings.contrast + 0.5 + settings.brightness;
        b = (b - 0.5) * settings.contrast + 0.5 + settings.brightness;
        r = lutR[Math.round(clamp01(r) * 255) * 4] / 255;
        g = lutG[Math.round(clamp01(g) * 255) * 4] / 255;
        b = lutB[Math.round(clamp01(b) * 255) * 4] / 255;
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = l + (r - l) * settings.saturation;
        g = l + (g - l) * settings.saturation;
        b = l + (b - l) * settings.saturation;
        if (settings.hue !== 0) {
          const a = settings.hue * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a);
          const yy = 0.299 * r + 0.587 * g + 0.114 * b;
          const ii = 0.596 * r - 0.274 * g - 0.322 * b;
          const q = 0.211 * r - 0.523 * g + 0.312 * b;
          const ri = ii * cs - q * sn, rq = ii * sn + q * cs;
          r = yy + 0.956 * ri + 0.621 * rq;
          g = yy - 0.272 * ri - 0.647 * rq;
          b = yy - 1.106 * ri + 1.703 * rq;
        }
        if (settings.invert > 0.5) { r = 1 - r; g = 1 - g; b = 1 - b; }
        if (settings.flowDisplay !== 'off') {
          const gx = Math.min(w - 1, x + 4), gy = Math.min(h - 1, y + 4);
          const dx = (0.2126 * cur[(gy * w + gx) * 3] + 0.7152 * cur[(gy * w + gx) * 3 + 1])
            - (0.2126 * cur[(y * w + x) * 3] + 0.7152 * cur[(y * w + x) * 3 + 1]);
          const mag = clamp01(Math.abs(dx) * settings.flowGain);
          if (settings.flowDisplay === 'magnitude') { r = g = b = mag; }
          else { r = clamp01(r * 0.2 + mag); g = clamp01(g * 0.2 + (dx > 0 ? mag : 0)); b = clamp01(b * 0.2 + (dx < 0 ? mag : 0)); }
        }
        const p = i * 4;
        d[p] = clamp01(r) * 255;
        d[p + 1] = clamp01(g) * 255;
        d[p + 2] = clamp01(b) * 255;
        d[p + 3] = 255;
      }
    }
    scratchCtx.putImageData(out, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(this.scratch, 0, 0);
    this.frame++;
  }

  dispose(): void {
    this.ring = [];
    this.temporal = null;
    this.bgMean = null;
    this.bgVar = null;
  }
}

function boxBlur(buf: Float32Array, w: number, h: number, radius: number): void {
  for (let c = 0; c < 3; c++) {
    const tmp = new Float32Array(w * h);
    const one = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) one[i] = buf[i * 3 + c];
    const win = radius * 2 + 1;
    for (let y = 0; y < h; y++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += one[y * w + Math.max(0, Math.min(w - 1, k))];
      for (let x = 0; x < w; x++) {
        tmp[y * w + x] = sum / win;
        const outX = Math.max(0, Math.min(w - 1, x - radius));
        const inX = Math.max(0, Math.min(w - 1, x + radius + 1));
        sum += one[y * w + inX] - one[y * w + outX];
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += tmp[Math.max(0, Math.min(h - 1, k)) * w + x];
      for (let y = 0; y < h; y++) {
        buf[(y * w + x) * 3 + c] = sum / win;
        const outY = Math.max(0, Math.min(h - 1, y - radius));
        const inY = Math.max(0, Math.min(h - 1, y + radius + 1));
        sum += tmp[inY * w + x] - tmp[outY * w + x];
      }
    }
  }
}

function boxBlur1(buf: Float32Array, w: number, h: number, radius: number): void {
  const three = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    three[i * 3] = buf[i]; three[i * 3 + 1] = buf[i]; three[i * 3 + 2] = buf[i];
  }
  boxBlur(three, w, h, radius);
  for (let i = 0; i < w * h; i++) buf[i] = three[i * 3];
}
