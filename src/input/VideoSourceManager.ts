import { attachVideoFrameCallback, normalizeSourceError, type InputSource, type VideoFrameCallbackHandle } from './InputSource';

export class VideoSourceManager implements InputSource {
  readonly kind = 'video' as const;
  readonly element: HTMLVideoElement;
  readonly canSeek = true;
  readonly canSwitchCamera = false;
  readonly hasAudio = false;

  private objectUrl: string | null = null;
  private frameListeners = new Set<() => void>();
  private callbackHandle: VideoFrameCallbackHandle | null = null;
  private fileName = 'Video';
  private fps = 30;

  constructor() {
    this.element = document.createElement('video');
    this.element.autoplay = true;
    this.element.muted = true;
    this.element.loop = true;
    this.element.playsInline = true;
    this.element.setAttribute('playsinline', '');
    this.element.crossOrigin = 'anonymous';
    this.element.addEventListener('error', () => {
      this.onError?.({ code: 'VideoDecodeError', message: 'Video file is corrupt or uses an unsupported codec.' });
    });
  }

  private onError?: (err: { code: string; message: string }) => void;
  setErrorHandler(cb: (err: { code: string; message: string }) => void): void { this.onError = cb; }

  get label(): string { return this.fileName; }
  get width(): number { return this.element.videoWidth || 0; }
  get height(): number { return this.element.videoHeight || 0; }
  get frameRate(): number { return this.fps; }
  get duration(): number { return Number.isFinite(this.element.duration) ? this.element.duration : 0; }
  get currentTime(): number { return this.element.currentTime || 0; }
  get paused(): boolean { return this.element.paused; }

  getAudioTracks(): MediaStreamTrack[] {
    const cap = (this.element as HTMLVideoElement & { captureStream?: (fps?: number) => MediaStream }).captureStream;
    if (typeof cap !== 'function') return [];
    return cap.call(this.element, 0).getAudioTracks();
  }

  async loadFile(file: File): Promise<void> {
    this.stop();
    this.fileName = file.name;
    const url = URL.createObjectURL(file);
    this.objectUrl = url;
    this.element.src = url;
    this.element.load();
    await new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        this.element.removeEventListener('loadeddata', onLoaded);
        this.element.removeEventListener('error', onError);
      };
      const onLoaded = () => { cleanup(); resolve(); };
      const onError = () => {
        cleanup();
        const err = { code: 'VideoDecodeError', message: 'Cannot decode video file. Try MP4 (H.264) or WebM (VP8/VP9).' };
        this.onError?.(err);
        reject(new Error(err.message));
      };
      this.element.addEventListener('loadeddata', onLoaded, { once: true });
      this.element.addEventListener('error', onError, { once: true });
    });
    this.fps = this.estimateFps();
    await this.element.play();
    this.callbackHandle?.cancel();
    this.callbackHandle = attachVideoFrameCallback(this.element, () => {
      for (const cb of this.frameListeners) cb();
    });
  }

  private estimateFps(): number {
    const rvfc = (this.element as HTMLVideoElement & { requestVideoFrameCallback?: unknown }).requestVideoFrameCallback;
    if (typeof rvfc === 'function') return 60;
    return 30;
  }

  async play(): Promise<void> { await this.element.play(); }
  pause(): void { this.element.pause(); }
  seek(time: number): void {
    if (this.duration > 0) this.element.currentTime = Math.max(0, Math.min(this.duration - 0.001, time));
  }
  setPlaybackRate(rate: number): void { this.element.playbackRate = Math.max(0.1, Math.min(4, rate)); }

  async stepFrame(delta = 1): Promise<void> {
    this.element.pause();
    const step = 1 / Math.max(1, this.fps);
    this.seek(this.currentTime + delta * step);
    await new Promise<void>((resolve) => {
      const rvfc = (this.element as HTMLVideoElement & { requestVideoFrameCallback?: unknown }).requestVideoFrameCallback;
      if (typeof rvfc === 'function') {
        (this.element as HTMLVideoElement & { requestVideoFrameCallback: (cb: () => void) => void })
          .requestVideoFrameCallback(() => resolve());
      } else {
        this.element.addEventListener('seeked', () => resolve(), { once: true });
      }
    });
    for (const cb of this.frameListeners) cb();
  }

  async start(): Promise<void> { await this.element.play(); }

  onFrame(cb: () => void): () => void {
    this.frameListeners.add(cb);
    return () => this.frameListeners.delete(cb);
  }

  stop(): void {
    this.callbackHandle?.cancel();
    this.callbackHandle = null;
    this.element.pause();
    this.element.removeAttribute('src');
    this.element.load();
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
  }

  dispose(): void {
    this.stop();
    this.frameListeners.clear();
    this.onError = undefined;
  }
}

export { normalizeSourceError };
