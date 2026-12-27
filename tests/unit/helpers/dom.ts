/** Minimal DOM/browser shims for node-environment unit tests. */

export class FakeEventTarget {
  private listeners = new Map<string, Set<(e: unknown) => void>>();
  addEventListener(type: string, fn: (e: unknown) => void): void {
    let set = this.listeners.get(type);
    if (!set) { set = new Set(); this.listeners.set(type, set); }
    set.add(fn);
  }
  removeEventListener(type: string, fn: (e: unknown) => void): void {
    this.listeners.get(type)?.delete(fn);
  }
  dispatchEvent(event: { type: string }): void {
    for (const fn of this.listeners.get(event.type) ?? []) fn(event);
  }
}

export function createImageData(w: number, h: number): ImageData {
  return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) } as ImageData;
}

export interface FakeCanvasCtx {
  canvas: FakeCanvas;
  pixels: Uint8ClampedArray;
  ops: string[];
  lineWidth: number;
  font: string;
  strokeStyle: string;
  fillStyle: string;
  globalAlpha: number;
  globalCompositeOperation: string;
  flipX: boolean;
  flipY: boolean;
  stack: Array<{ flipX: boolean; flipY: boolean }>;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  arc(x: number, y: number, r: number, a0: number, a1: number): void;
  fill(): void;
  fillText(text: string, x: number, y: number): void;
  drawImage(source: unknown, x: number, y: number, w?: number, h?: number): void;
  getImageData(x: number, y: number, w: number, h: number): ImageData;
  putImageData(img: ImageData, x: number, y: number): void;
  createImageData(w: number, h: number): ImageData;
}

const rafTimers = new Set<ReturnType<typeof setTimeout>>();

export class FakeCanvas extends FakeEventTarget {
  width = 300;
  height = 150;
  private ctx2d: FakeCanvasCtx | null = null;
  getContext(type: string): FakeCanvasCtx | null {
    if (type !== '2d') return null;
    if (this.ctx2d) return this.ctx2d;
    const canvas = this;
    const ctx: FakeCanvasCtx = {
      canvas,
      pixels: new Uint8ClampedArray(this.width * this.height * 4),
      ops: [],
      lineWidth: 1,
      font: '10px monospace',
      strokeStyle: '#000',
      fillStyle: '#000',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      flipX: false,
      flipY: false,
      stack: [],
      save() { this.ops.push('save'); this.stack.push({ flipX: this.flipX, flipY: this.flipY }); },
      restore() {
        this.ops.push('restore');
        const prev = this.stack.pop();
        if (prev) { this.flipX = prev.flipX; this.flipY = prev.flipY; }
      },
      translate() { this.ops.push('translate'); },
      scale(x: number, y: number) {
        this.ops.push('scale');
        if (x < 0) this.flipX = !this.flipX;
        if (y < 0) this.flipY = !this.flipY;
      },
      clearRect() { this.pixels.fill(0); this.ops.push('clearRect'); },
      fillRect(x: number, y: number, w: number, h: number) {
        this.ops.push('fillRect');
        for (let yy = Math.max(0, y | 0); yy < Math.min(canvas.height, (y + h) | 0); yy++) {
          for (let xx = Math.max(0, x | 0); xx < Math.min(canvas.width, (x + w) | 0); xx++) {
            const p = (yy * canvas.width + xx) * 4;
            this.pixels[p] = 255; this.pixels[p + 1] = 255; this.pixels[p + 2] = 255; this.pixels[p + 3] = 255;
          }
        }
      },
      strokeRect() { this.ops.push('strokeRect'); },
      beginPath() { this.ops.push('beginPath'); },
      arc() { this.ops.push('arc'); },
      fill() { this.ops.push('fill'); },
      fillText() { this.ops.push('fillText'); },
      drawImage(source: unknown, _x: number, _y: number, w?: number, h?: number) {
        this.ops.push('drawImage');
        const src = source as FakeCanvas | FakeVideo;
        const srcW = src.width || (src as FakeVideo).videoWidth || canvas.width;
        const srcH = src.height || (src as FakeVideo).videoHeight || canvas.height;
        const dw = w ?? canvas.width;
        const dh = h ?? canvas.height;
        const srcPixels = source instanceof FakeCanvas
          ? source.ctx2d?.pixels
          : (source as FakeVideo).pixels;
        if (!srcPixels) return;
        for (let y = 0; y < dh; y++) {
          const sy = Math.min(srcH - 1, Math.floor(y / dh * srcH));
          for (let x = 0; x < dw; x++) {
            const sx = Math.min(srcW - 1, Math.floor((this.flipX ? (1 - x / dw) : (x / dw)) * srcW));
            const sp = (sy * srcW + sx) * 4;
            const dp = (y * canvas.width + x) * 4;
            if (dp + 3 >= this.pixels.length) continue;
            this.pixels[dp] = srcPixels[sp];
            this.pixels[dp + 1] = srcPixels[sp + 1];
            this.pixels[dp + 2] = srcPixels[sp + 2];
            this.pixels[dp + 3] = 255;
          }
        }
      },
      getImageData(x: number, y: number, w: number, h: number) {
        const out = createImageData(w, h);
        for (let yy = 0; yy < h; yy++) {
          for (let xx = 0; xx < w; xx++) {
            const sp = ((y + yy) * canvas.width + (x + xx)) * 4;
            const dp = (yy * w + xx) * 4;
            out.data[dp] = this.pixels[sp] ?? 0;
            out.data[dp + 1] = this.pixels[sp + 1] ?? 0;
            out.data[dp + 2] = this.pixels[sp + 2] ?? 0;
            out.data[dp + 3] = 255;
          }
        }
        return out;
      },
      putImageData(img: ImageData, x: number, y: number) {
        this.ops.push('putImageData');
        for (let yy = 0; yy < img.height; yy++) {
          for (let xx = 0; xx < img.width; xx++) {
            const sp = (yy * img.width + xx) * 4;
            const dp = ((y + yy) * canvas.width + (x + xx)) * 4;
            if (dp + 3 >= this.pixels.length) continue;
            this.pixels[dp] = img.data[sp];
            this.pixels[dp + 1] = img.data[sp + 1];
            this.pixels[dp + 2] = img.data[sp + 2];
            this.pixels[dp + 3] = img.data[sp + 3];
          }
        }
      },
      createImageData(w: number, h: number) { return createImageData(w, h); },
    };
    this.ctx2d = ctx;
    return ctx;
  }
  captureStream?: (fps?: number) => MediaStream;
  toBlob(cb: (blob: Blob | null) => void, type?: string): void {
    cb(new Blob(['fake-image'], { type: type ?? 'image/png' }));
  }
  setPixels(r: number, g: number, b: number, x0 = 0, x1 = this.width): void {
    const ctx = this.getContext('2d');
    if (!ctx) return;
    for (let y = 0; y < this.height; y++) {
      for (let x = x0; x < Math.min(x1, this.width); x++) {
        const p = (y * this.width + x) * 4;
        ctx.pixels[p] = r; ctx.pixels[p + 1] = g; ctx.pixels[p + 2] = b; ctx.pixels[p + 3] = 255;
      }
    }
  }
}

export class FakeVideo extends FakeEventTarget {
  width = 640;
  height = 480;
  videoWidth = 640;
  videoHeight = 480;
  currentTime = 0;
  duration = 10;
  paused = true;
  readyState = 4;
  playbackRate = 1;
  loop = false;
  muted = false;
  autoplay = false;
  playsInline = false;
  crossOrigin = '';
  src = '';
  style = {} as Record<string, string>;
  srcObject: MediaStream | null = null;
  pixels = new Uint8ClampedArray(640 * 480 * 4);
  setAttribute(): void {}
  removeAttribute(name: string): void { if (name === 'src') this.src = ''; }
  load(): void {}
  remove(): void {}
  async play(): Promise<void> { this.paused = false; this.dispatchEvent({ type: 'play' }); }
  pause(): void { this.paused = true; this.dispatchEvent({ type: 'pause' }); }
}

export class FakeMediaStream {
  private tracks: FakeTrack[];
  constructor(tracks: FakeTrack[] = []) { this.tracks = tracks; }
  getTracks(): FakeTrack[] { return this.tracks; }
  getVideoTracks(): FakeTrack[] { return this.tracks.filter((t) => t.kind === 'video'); }
  getAudioTracks(): FakeTrack[] { return this.tracks.filter((t) => t.kind === 'audio'); }
  addTrack(t: FakeTrack): void { this.tracks.push(t); }
}

export class FakeTrack {
  kind: 'video' | 'audio';
  readyState = 'live';
  stopped = false;
  onended: (() => void) | null = null;
  constructor(kind: 'video' | 'audio' = 'video') { this.kind = kind; }
  stop(): void { this.stopped = true; this.readyState = 'ended'; }
  async applyConstraints(): Promise<void> {}
}

export class FakeStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number { return this.map.size; }
  clear(): void { this.map.clear(); }
  getItem(key: string): string | null { return this.map.get(key) ?? null; }
  key(index: number): string | null { return Array.from(this.map.keys())[index] ?? null; }
  removeItem(key: string): void { this.map.delete(key); }
  setItem(key: string, value: string): void { this.map.set(key, value); }
}

export function installDom(): void {
  const g = globalThis as Record<string, unknown>;
  const doc = {
    createElement(tag: string) {
      if (tag === 'canvas') return new FakeCanvas();
      if (tag === 'video') return new FakeVideo();
      return { click() {}, remove() {}, setAttribute() {}, style: {} };
    },
    body: { appendChild() {} },
  };
  g.document = doc;
  g.HTMLCanvasElement = FakeCanvas;
  g.HTMLVideoElement = FakeVideo;
  g.Event = class { constructor(public type: string) {} };
  g.localStorage = new FakeStorage();
  g.requestAnimationFrame = (cb: (t: number) => void) => {
    const id = setTimeout(() => {
      rafTimers.delete(id);
      if (typeof globalThis.requestAnimationFrame === 'function') cb(performance.now());
    }, 16);
    rafTimers.add(id);
    return id as unknown as number;
  };
  g.cancelAnimationFrame = (id: number) => {
    rafTimers.delete(id as unknown as ReturnType<typeof setTimeout>);
    clearTimeout(id);
  };
}

export function uninstallDom(): void {
  const g = globalThis as Record<string, unknown>;
  for (const id of rafTimers) clearTimeout(id);
  rafTimers.clear();
  for (const k of ['document', 'HTMLCanvasElement', 'HTMLVideoElement', 'Event', 'localStorage', 'navigator', 'MediaRecorder', 'requestAnimationFrame', 'cancelAnimationFrame']) {
    delete g[k];
  }
}
