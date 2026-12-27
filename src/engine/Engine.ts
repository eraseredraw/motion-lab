import { Canvas2DRenderer } from '../canvas/Canvas2DRenderer';
import { clamp, cloneLayers, cloneSettings, DEFAULT_SETTINGS, defaultLayers } from '../core/defaults';
import { EventBus } from '../core/eventBus';
import { loadSession, saveSession } from '../core/persistence';
import type {
  CameraConstraints,
  EngineSettings,
  ExportOptions,
  Layer,
  PerformanceMetrics,
  Preset,
  RecordingState,
  SourceCapabilities,
  SourceKind,
} from '../core/types';
import { WebGLRenderer } from '../gl/WebGLRenderer';
import { CameraManager } from '../input/CameraManager';
import { DemoSource } from '../input/DemoSource';
import type { InputSource } from '../input/InputSource';
import { VideoSourceManager } from '../input/VideoSourceManager';
import { downsampleToGray, extractRegions, RegionTracker } from '../motion/regions';
import { exportRecording, exportSnapshot } from './ExportManager';
import { AdaptiveQualityController, PerformanceMonitor } from './PerformanceMonitor';
import { RecordingManager } from './RecordingManager';

export interface EngineOptions {
  canvas: HTMLCanvasElement;
  overlayCanvas?: HTMLCanvasElement;
  forceCanvas2D?: boolean;
  autoStartDemo?: boolean;
  onBackendFallback?: (reason: string) => void;
  onCanvasReplaced?: (canvas: HTMLCanvasElement) => void;
}

type Renderer = WebGLRenderer | Canvas2DRenderer;

export class Engine {
  readonly bus = new EventBus();
  readonly canvas: HTMLCanvasElement;
  readonly overlayCanvas: HTMLCanvasElement | null;
  readonly camera: CameraManager;
  readonly video: VideoSourceManager;
  readonly demo: DemoSource;
  readonly recorder: RecordingManager;

  private renderer: Renderer;
  private source: InputSource | null = null;
  private settings: EngineSettings;
  private layers: Layer[];
  private activePresetId = 'classic-difference';
  private monitor = new PerformanceMonitor();
  private adaptive = new AdaptiveQualityController();
  private tracker = new RegionTracker();
  private sourceUnsub: (() => void) | null = null;
  private raf = 0;
  private dirty = true;
  private running = false;
  private lastFrameTime = 0;
  private lastMetricsEmit = 0;
  private lastRegionsTime = 0;
  private lastMetrics: PerformanceMetrics | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private containerWidth = 360;
  private containerHeight = 640;
  private contextLost = false;
  private disposed = false;
  private fallbackCallback?: (reason: string) => void;

  constructor(options: EngineOptions) {
    this.canvas = options.canvas;
    this.overlayCanvas = options.overlayCanvas ?? null;
    const session = loadSession();
    this.settings = session?.settings ?? cloneSettings(DEFAULT_SETTINGS);
    this.layers = session?.layers ?? defaultLayers();
    this.activePresetId = session?.activePresetId ?? 'classic-difference';

    try {
      if (options.forceCanvas2D) throw new Error('Canvas2D forced');
      this.renderer = new WebGLRenderer(this.canvas, {
        onContextLost: () => {
          this.contextLost = true;
          this.bus.emit('error', { code: 'WebGLContextLost', message: 'GPU context lost. Waiting for restore...' });
        },
        onContextRestored: () => {
          this.contextLost = false;
          this.renderer.resetBackground();
          this.dirty = true;
          this.bus.emit('backend', 'webgl2');
        },
      });
      const check = this.renderer.validateShaders();
      if (!check.ok) throw new Error(`Shader validation failed: ${check.errors.join('; ')}`);
    } catch (err) {
      // A canvas that already has a WebGL2 context cannot switch to 2d; replace the DOM node.
      if (!this.canvas.getContext('2d')) {
        const replacement = document.createElement('canvas');
        replacement.className = this.canvas.className;
        replacement.id = this.canvas.id;
        replacement.style.cssText = this.canvas.style.cssText;
        this.canvas.parentNode?.insertBefore(replacement, this.canvas);
        this.canvas.remove();
        this.canvas = replacement;
        options.onCanvasReplaced?.(replacement);
      }
      this.renderer = new Canvas2DRenderer(this.canvas);
      (options.onBackendFallback ?? this.fallbackCallback)?.(err instanceof Error ? err.message : String(err));
    }

    this.camera = new CameraManager((error) => {
      this.bus.emit('source', { kind: 'camera', capabilities: null, error });
      this.bus.emit('error', error);
    });
    this.video = new VideoSourceManager();
    this.video.setErrorHandler((error) => {
      this.bus.emit('source', { kind: 'video', capabilities: null, error });
      this.bus.emit('error', error);
    });
    this.demo = new DemoSource();
    this.recorder = new RecordingManager((state) => this.bus.emit('recording', state));

    if (options.autoStartDemo !== false) {
      void this.setSource('demo');
    }
    this.start();
  }

  onBackendFallback(cb: (reason: string) => void): void { this.fallbackCallback = cb; }

  getSettings(): EngineSettings { return cloneSettings(this.settings); }
  getLayers(): Layer[] { return cloneLayers(this.layers); }
  getActivePresetId(): string { return this.activePresetId; }
  getBackend(): 'webgl2' | 'canvas2d' { return this.renderer.backend; }
  getMetrics(): PerformanceMetrics | null { return this.lastMetrics; }
  getSourceKind(): SourceKind | null { return this.source?.kind ?? null; }
  getSupportedRecordingMimeTypes(): string[] { return this.recorder.getSupportedMimeTypes(); }
  getRecordingState(): RecordingState { return this.recorder.getState(); }
  validateShaders(): { ok: boolean; errors: string[] } { return this.renderer.validateShaders(); }

  setViewport(width: number, height: number): void {
    this.containerWidth = Math.max(120, width);
    this.containerHeight = Math.max(120, height);
    this.resizeOutput();
  }

  private effectiveScale(): number {
    const modeFactor = this.settings.powerMode === 'low' ? 0.7
      : this.settings.powerMode === 'balanced' ? 0.9 : 1;
    const adaptive = this.settings.adaptiveQuality ? this.adaptive.getLevel() : 1;
    return clamp(this.settings.resolutionScale * modeFactor * adaptive, 0.2, 1);
  }

  private resizeOutput(): void {
    const srcW = this.source ? (this.source.element instanceof HTMLVideoElement ? this.source.element.videoWidth : this.source.width) : 640;
    const srcH = this.source ? (this.source.element instanceof HTMLVideoElement ? this.source.element.videoHeight : this.source.height) : 480;
    const aspect = srcW > 0 && srcH > 0 ? srcW / srcH : 4 / 3;
    const boxW = this.containerWidth;
    const boxH = this.containerHeight;
    let fitW = boxW, fitH = boxW / aspect;
    if (fitH > boxH) { fitH = boxH; fitW = boxH * aspect; }
    const scale = this.effectiveScale();
    const maxDim = this.settings.powerMode === 'low' ? 720 : this.settings.powerMode === 'balanced' ? 960 : 1280;
    const outW = clamp(Math.round(fitW * scale), 64, maxDim);
    const outH = clamp(Math.round(fitH * scale), 64, maxDim);
    if (this.canvas.width !== outW || this.canvas.height !== outH) {
      this.canvas.width = outW;
      this.canvas.height = outH;
      this.dirty = true;
    }
  }

  private scheduleSessionSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      saveSession({ settings: this.settings, layers: this.layers, activePresetId: this.activePresetId });
    }, 350);
  }

  setSettings(patch: Partial<EngineSettings>): void {
    this.settings = { ...this.settings, ...patch, effects: { ...this.settings.effects, ...(patch.effects ?? {}) } };
    if (patch.powerMode) this.adaptive.reset();
    if (patch.resolutionScale !== undefined || patch.powerMode !== undefined || patch.adaptiveQuality !== undefined) {
      this.resizeOutput();
    }
    this.dirty = true;
    this.bus.emit('settings', this.getSettings());
    this.scheduleSessionSave();
  }

  resetSettings(): void {
    this.settings = cloneSettings(DEFAULT_SETTINGS);
    this.layers = defaultLayers();
    this.activePresetId = 'classic-difference';
    this.adaptive.reset();
    this.resizeOutput();
    this.renderer.resetBackground();
    this.dirty = true;
    this.bus.emit('settings', this.getSettings());
    this.bus.emit('layers', this.getLayers());
    this.scheduleSessionSave();
  }

  setLayers(layers: Layer[]): void {
    // Sources are processor outputs, never other layers -> DAG cycles impossible.
    this.layers = cloneLayers(layers);
    this.dirty = true;
    this.bus.emit('layers', this.getLayers());
    this.scheduleSessionSave();
  }

  loadPreset(preset: Preset): void {
    this.settings = cloneSettings(preset.settings);
    this.layers = cloneLayers(preset.layers);
    this.activePresetId = preset.id;
    this.adaptive.reset();
    this.resizeOutput();
    this.renderer.resetBackground();
    this.dirty = true;
    this.bus.emit('settings', this.getSettings());
    this.bus.emit('layers', this.getLayers());
    this.scheduleSessionSave();
  }

  resetBackground(): void {
    this.renderer.resetBackground();
    this.tracker.reset();
    this.dirty = true;
  }

  private sourceGeneration = 0;

  async setSource(kind: SourceKind, options?: { camera?: Partial<CameraConstraints>; file?: File }): Promise<SourceCapabilities | null> {
    const gen = ++this.sourceGeneration;
    this.recorder.getState().active && await this.stopRecording();
    this.sourceUnsub?.();
    this.sourceUnsub = null;
    this.camera.stop();
    this.video.stop();
    this.demo.stop();
    this.source = null;
    this.monitor.reset();
    this.adaptive.reset();
    this.tracker.reset();
    this.renderer.resetBackground();

    let active: InputSource | null = null;
    try {
      switch (kind) {
        case 'camera':
          if (options?.camera) await this.camera.setConstraints(options.camera);
          await this.camera.start();
          active = this.camera;
          break;
        case 'video':
          if (!options?.file) throw new Error('Video file required');
          await this.video.loadFile(options.file);
          active = this.video;
          break;
        case 'demo':
        default:
          await this.demo.start();
          active = this.demo;
          break;
      }
    } catch (err) {
      if (gen !== this.sourceGeneration) return null;
      const code = err instanceof Error ? err.name : 'SourceError';
      const message = err instanceof Error ? err.message : String(err);
      this.bus.emit('source', { kind, capabilities: null, error: { code, message } });
      this.bus.emit('error', { code, message });
      // Keep the stage live instead of a black canvas when a source fails.
      try {
        await this.demo.start();
        if (gen !== this.sourceGeneration) { this.demo.stop(); return null; }
        this.source = this.demo;
        this.sourceUnsub = this.demo.onFrame(() => { this.dirty = true; });
        this.resizeOutput();
        this.dirty = true;
        this.bus.emit('source', { kind: 'demo', capabilities: this.demoCapabilities(), error: null });
      } catch {
        // Demo source unavailable; leave stage idle.
      }
      return null;
    }

    if (gen !== this.sourceGeneration) {
      active.stop();
      return null;
    }

    this.source = active;
    this.sourceUnsub = active.onFrame(() => { this.dirty = true; });
    this.resizeOutput();
    this.dirty = true;
    const el = active.element;
    const caps: SourceCapabilities = {
      kind: active.kind,
      label: active.label,
      width: el instanceof HTMLVideoElement ? (el.videoWidth || active.width) : active.width,
      height: el instanceof HTMLVideoElement ? (el.videoHeight || active.height) : active.height,
      frameRate: active.frameRate,
      hasAudio: active.hasAudio,
      canSeek: active.canSeek,
      canSwitchCamera: active.canSwitchCamera,
    };
    this.bus.emit('source', { kind: active.kind, capabilities: caps, error: null });
    return caps;
  }

  async switchCamera(): Promise<SourceCapabilities | null> {
    await this.camera.switchCamera();
    this.source = this.camera;
    this.sourceUnsub?.();
    this.sourceUnsub = this.camera.onFrame(() => { this.dirty = true; });
    this.renderer.resetBackground();
    this.resizeOutput();
    this.dirty = true;
    const caps: SourceCapabilities = {
      kind: 'camera', label: this.camera.label, width: this.camera.width, height: this.camera.height,
      frameRate: this.camera.frameRate, hasAudio: this.camera.hasAudio, canSeek: false, canSwitchCamera: true,
    };
    this.bus.emit('source', { kind: 'camera', capabilities: caps, error: null });
    return caps;
  }

  async setCameraConstraints(patch: Partial<CameraConstraints>): Promise<void> {
    const wasActive = this.source === this.camera;
    await this.camera.setConstraints(patch);
    if (wasActive) {
      this.source = this.camera;
      this.renderer.resetBackground();
      this.resizeOutput();
      this.dirty = true;
      this.bus.emit('source', {
        kind: 'camera',
        capabilities: {
          kind: 'camera', label: this.camera.label, width: this.camera.width, height: this.camera.height,
          frameRate: this.camera.frameRate, hasAudio: this.camera.hasAudio, canSeek: false, canSwitchCamera: true,
        },
        error: null,
      });
    }
  }

  stopSource(): void {
    this.sourceUnsub?.();
    this.sourceUnsub = null;
    this.camera.stop();
    this.video.stop();
    this.demo.stop();
    this.source = null;
    this.bus.emit('source', { kind: 'demo', capabilities: null, error: null });
  }

  videoControl(action: 'play' | 'pause' | 'seek' | 'rate' | 'step', value?: number): void {
    if (this.source !== this.video) return;
    if (action === 'play') void this.video.play();
    else if (action === 'pause') this.video.pause();
    else if (action === 'seek' && value !== undefined) this.video.seek(value);
    else if (action === 'rate' && value !== undefined) this.video.setPlaybackRate(value);
    else if (action === 'step' && value !== undefined) void this.video.stepFrame(value);
    this.dirty = true;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    const loop = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      if (!this.dirty || !this.source || this.contextLost) return;
      const el = this.source.element;
      if (el instanceof HTMLVideoElement && el.readyState < 2) return;
      this.dirty = false;
      this.processFrame(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private demoCapabilities(): SourceCapabilities {
    const d = this.demo;
    return {
      kind: 'demo', label: d.label, width: d.width, height: d.height,
      frameRate: d.frameRate, hasAudio: d.hasAudio, canSeek: d.canSeek, canSwitchCamera: d.canSwitchCamera,
    };
  }

  private drawRegionOverlay(regions: PerformanceMetrics['regions']): void {
    const overlay = this.overlayCanvas;
    if (!overlay) return;
    const ctx = overlay.getContext('2d');
    if (!ctx) return;
    if (overlay.width !== this.canvas.width || overlay.height !== this.canvas.height) {
      overlay.width = this.canvas.width;
      overlay.height = this.canvas.height;
    }
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    if (!this.settings.regionsEnabled || !regions.length) return;
    ctx.lineWidth = Math.max(1, overlay.width / 320);
    ctx.font = `${Math.max(9, Math.round(overlay.width / 40))}px monospace`;
    for (const r of regions) {
      ctx.strokeStyle = 'rgba(0, 240, 210, 0.9)';
      ctx.fillStyle = 'rgba(0, 240, 210, 0.12)';
      const x = r.x * overlay.width, y = r.y * overlay.height;
      const w = r.w * overlay.width, h = r.h * overlay.height;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
      ctx.fillStyle = '#00f0d2';
      ctx.beginPath();
      ctx.arc(r.cx * overlay.width, r.cy * overlay.height, Math.max(2, overlay.width / 160), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(`#${r.id} ${r.area}`, x + 2, Math.max(10, y - 3));
    }
  }

  private processFrame(now: number): void {
    const start = this.monitor.beginFrame(now);
    if (!this.source) return;
    const el = this.source.element;
    const srcW = el instanceof HTMLVideoElement ? el.videoWidth : el.width;
    const srcH = el instanceof HTMLVideoElement ? el.videoHeight : el.height;

    // Adaptive quality may alter resolution; keep canvas synced
    const scale = this.effectiveScale();
    if (Math.abs(scale - this.lastAppliedScale) > 0.02) {
      this.lastAppliedScale = scale;
      this.resizeOutput();
    }
    this.renderer.render(el, this.settings, this.layers, now * 0.001);
    const processEnd = performance.now();

    let regions = this.lastMetrics?.regions ?? [];
    if (this.settings.regionsEnabled && now - this.lastRegionsTime > 80) {
      this.lastRegionsTime = now;
      const gw = 64, gh = 48;
      let gray: Float32Array | null = null;
      if (this.renderer instanceof WebGLRenderer) {
        const pixels = this.renderer.readMaskGrid(gw, gh);
        if (pixels) gray = downsampleToGray(pixels, gw, gh, gw, gh, true);
      } else {
        const ctx = this.canvas.getContext('2d');
        if (ctx) {
          const pixels = ctx.getImageData(0, 0, this.canvas.width, this.canvas.height).data;
          gray = downsampleToGray(pixels, this.canvas.width, this.canvas.height, gw, gh, false);
        }
      }
      if (gray) {
        const raw = extractRegions(gray, gw, gh, {
          threshold: Math.max(0.05, this.settings.maskThreshold),
          minArea: this.settings.regionsMinArea,
        });
        const dt = this.lastFrameTime > 0 ? (now - this.lastFrameTime) / 1000 : 1 / 30;
        regions = this.tracker.update(raw, dt);
      }
    } else if (!this.settings.regionsEnabled) {
      regions = [];
    }
    this.drawRegionOverlay(regions);

    const metrics = this.monitor.record(
      start, processEnd, performance.now(),
      srcW, srcH, this.canvas.width, this.canvas.height,
      this.effectiveScale(), this.renderer.backend,
      this.adaptive.getLevel(), regions,
    );
    this.adaptive.update(metrics.fps, this.settings.powerMode, this.settings.adaptiveQuality);
    this.lastFrameTime = now;
    if (now - this.lastMetricsEmit > 180) {
      this.lastMetricsEmit = now;
      this.lastMetrics = metrics;
      this.bus.emit('metrics', metrics);
    }
  }

  private lastAppliedScale = 0;

  async snapshot(options: ExportOptions = { format: 'png', quality: 0.94 }): Promise<{ filename: string; blob: Blob }> {
    return exportSnapshot(this.canvas, options);
  }

  startRecording(options?: { fps?: number; bitsPerSecond?: number; mimeType?: string }): void {
    const audio = this.settings.audioEnabled ? this.source?.getAudioTracks() ?? [] : [];
    this.recorder.start(this.canvas, {
      fps: options?.fps ?? 30,
      bitsPerSecond: options?.bitsPerSecond ?? (this.settings.powerMode === 'low' ? 1_500_000 : 4_000_000),
      mimeType: options?.mimeType,
      audioTracks: audio,
    });
  }

  pauseRecording(): void { this.recorder.pause(); }
  resumeRecording(): void { this.recorder.resume(); }
  async stopRecording(): Promise<string | null> {
    try {
      const state = this.recorder.getState();
      const blob = await this.recorder.stop();
      if (blob.size > 0) return exportRecording(blob, state.mimeType);
      return null;
    } catch {
      return null;
    }
  }

  /** Exposed for automated context-loss recovery testing. */
  loseContextForTest(): boolean {
    if (!(this.renderer instanceof WebGLRenderer)) return false;
    const ext = this.renderer.gl.getExtension('WEBGL_lose_context');
    if (!ext) return false;
    ext.loseContext();
    setTimeout(() => ext.restoreContext(), 100);
    return true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.running = false;
    cancelAnimationFrame(this.raf);
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.sourceUnsub?.();
    this.recorder.dispose();
    this.camera.dispose();
    this.video.dispose();
    this.demo.dispose();
    this.renderer.dispose();
    this.bus.clear();
  }
}
