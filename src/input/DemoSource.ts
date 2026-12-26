import type { InputSource } from './InputSource';

/**
 * Synthetic moving scene for offline testing, PWA demo and devices without a camera.
 * Deterministic time-based animation: no external assets, real pixel motion.
 */
export class DemoSource implements InputSource {
  readonly kind = 'demo' as const;
  readonly element: HTMLCanvasElement;
  readonly canSeek = false;
  readonly canSwitchCamera = false;
  readonly hasAudio = false;
  readonly frameRate = 30;

  private ctx: CanvasRenderingContext2D;
  private listeners = new Set<() => void>();
  private raf = 0;
  private running = false;
  private startMs = 0;
  width: number;
  height: number;

  constructor(width = 640, height = 480) {
    this.element = document.createElement('canvas');
    this.element.width = width;
    this.element.height = height;
    this.width = width;
    this.height = height;
    const ctx = this.element.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas2D unavailable for DemoSource');
    this.ctx = ctx;
  }

  get label(): string { return 'Demo Scene'; }

  setSize(width: number, height: number): void {
    this.width = Math.max(64, Math.round(width));
    this.height = Math.max(64, Math.round(height));
    this.element.width = this.width;
    this.element.height = this.height;
  }

  getAudioTracks(): MediaStreamTrack[] { return []; }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.startMs = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      this.render((now - this.startMs) * 0.001);
      for (const cb of this.listeners) cb();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** Render one deterministic frame at timestamp t (seconds). Useful for tests. */
  render(t: number): void {
    const { ctx, width: w, height: h } = this;
    ctx.fillStyle = '#0b1018';
    ctx.fillRect(0, 0, w, h);

    // Static grid / background texture (should subtract out)
    ctx.strokeStyle = 'rgba(80,110,150,0.22)';
    ctx.lineWidth = Math.max(1, w / 400);
    const step = w / 8;
    for (let x = 0; x <= w; x += step) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y <= h; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    // Moving disc with gradient
    const cx = w * (0.5 + 0.32 * Math.sin(t * 1.15));
    const cy = h * (0.5 + 0.28 * Math.cos(t * 0.83));
    const r = Math.min(w, h) * 0.16;
    const grad = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.5, '#44d9ff');
    grad.addColorStop(1, '#1840a8');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();

    // Rotating bar
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.rotate(t * 0.9);
    ctx.fillStyle = '#ff7043';
    ctx.fillRect(-w * 0.22, -h * 0.025, w * 0.44, h * 0.05);
    ctx.restore();

    // Secondary small square
    const sx = w * (0.5 + 0.38 * Math.cos(t * 1.9 + 1));
    const sy = h * (0.5 + 0.34 * Math.sin(t * 1.45 + 0.5));
    const s = Math.min(w, h) * 0.08;
    ctx.fillStyle = '#b6ff5c';
    ctx.fillRect(sx - s / 2, sy - s / 2, s, s);
  }

  onFrame(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  dispose(): void {
    this.stop();
    this.listeners.clear();
  }
}
