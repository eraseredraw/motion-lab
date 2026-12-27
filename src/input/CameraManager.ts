import type { CameraConstraints } from '../core/types';
import { attachVideoFrameCallback, normalizeSourceError, type InputSource, type VideoFrameCallbackHandle } from './InputSource';

const RESOLUTION_MAP: Record<CameraConstraints['resolution'], { width: number; height: number }> = {
  low: { width: 640, height: 480 },
  medium: { width: 960, height: 720 },
  high: { width: 1280, height: 720 },
  ultra: { width: 1920, height: 1080 },
};

export class CameraManager implements InputSource {
  readonly kind = 'camera' as const;
  readonly element: HTMLVideoElement;
  readonly canSeek = false;
  readonly canSwitchCamera = true;

  private stream: MediaStream | null = null;
  private constraints: CameraConstraints = { facingMode: 'environment', resolution: 'medium', frameRate: 30 };
  private frameListeners = new Set<() => void>();
  private callbackHandle: VideoFrameCallbackHandle | null = null;
  private onLost?: (err: { code: string; message: string }) => void;
  private generation = 0;
  private started = false;

  constructor(onLost?: (err: { code: string; message: string }) => void) {
    this.onLost = onLost;
    this.element = document.createElement('video');
    this.element.autoplay = true;
    this.element.muted = true;
    this.element.playsInline = true;
    this.element.setAttribute('playsinline', '');
    this.element.crossOrigin = 'anonymous';
    // iOS Safari / mobile browsers require the video element in the DOM for inline playback.
    this.element.style.position = 'fixed';
    this.element.style.width = '1px';
    this.element.style.height = '1px';
    this.element.style.opacity = '0';
    this.element.style.pointerEvents = 'none';
    this.element.style.zIndex = '-1';
    document.body?.appendChild(this.element);
  }

  get label(): string { return `Camera (${this.constraints.facingMode})`; }
  get hasAudio(): boolean { return !!this.stream && this.stream.getAudioTracks().length > 0; }
  get width(): number { return this.element.videoWidth || RESOLUTION_MAP[this.constraints.resolution].width; }
  get height(): number { return this.element.videoHeight || RESOLUTION_MAP[this.constraints.resolution].height; }
  get frameRate(): number { return this.constraints.frameRate; }

  getStream(): MediaStream | null { return this.stream; }
  getAudioTracks(): MediaStreamTrack[] { return this.stream?.getAudioTracks() ?? []; }
  getVideoTracks(): MediaStreamTrack[] { return this.stream?.getVideoTracks() ?? []; }
  getConstraints(): CameraConstraints { return { ...this.constraints }; }

  async setConstraints(partial: Partial<CameraConstraints>): Promise<void> {
    const currentTrack = this.getVideoTracks()[0];
    const next = { ...this.constraints, ...partial };
    this.constraints = next;
    if (currentTrack && partial.resolution !== undefined) {
      const res = RESOLUTION_MAP[next.resolution];
      try {
        await currentTrack.applyConstraints({ width: { ideal: res.width }, height: { ideal: res.height } });
      } catch {
        // Overconstrained: restart with ideal constraints
        if (this.started) await this.start();
      }
    }
    if (currentTrack && partial.frameRate !== undefined) {
      try {
        await currentTrack.applyConstraints({ frameRate: { ideal: next.frameRate } });
      } catch {
        // ignore unsupported frame rate
      }
    }
    if (partial.facingMode !== undefined || partial.deviceId !== undefined) {
      if (this.started) await this.start();
    }
  }

  async switchCamera(): Promise<void> {
    this.constraints.facingMode = this.constraints.facingMode === 'user' ? 'environment' : 'user';
    this.constraints.deviceId = undefined;
    await this.start();
  }

  async start(): Promise<void> {
    const gen = ++this.generation;
    this.stopStreamOnly();
    this.started = true;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      const err = new Error('Camera API unavailable. Use HTTPS or localhost.');
      err.name = 'SecurityError';
      this.onLost?.({ code: err.name, message: err.message });
      throw err;
    }
    const res = RESOLUTION_MAP[this.constraints.resolution];
    const videoConstraints: MediaTrackConstraints = {
      facingMode: { ideal: this.constraints.facingMode },
      width: { ideal: res.width },
      height: { ideal: res.height },
      frameRate: { ideal: this.constraints.frameRate },
    };
    if (this.constraints.deviceId) videoConstraints.deviceId = { exact: this.constraints.deviceId };

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      const noRetry = ['NotAllowedError', 'PermissionDeniedError', 'SecurityError', 'AbortError', 'NotReadableError'];
      if (noRetry.includes(name)) {
        this.started = false;
        const normalized = normalizeSourceError(err);
        this.onLost?.(normalized);
        throw err;
      }
      // Relax constraints once for devices that reject ideal constraints
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: this.constraints.facingMode } }, audio: false });
      } catch (relaxedErr) {
        this.started = false;
        const normalized = normalizeSourceError(relaxedErr);
        this.onLost?.(normalized);
        throw relaxedErr;
      }
    }
    if (gen !== this.generation) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;
    const track = stream.getVideoTracks()[0];
    if (track) {
      track.onended = () => {
        if (gen === this.generation && this.started) {
          this.onLost?.({ code: 'TrackEnded', message: 'Camera stream was lost. Reconnect to resume.' });
        }
      };
    }
    this.element.srcObject = stream;
    try {
      await this.element.play();
    } catch (err) {
      // Mobile browsers can abort the first play() immediately after srcObject changes.
      await new Promise((r) => setTimeout(r, 120));
      try {
        await this.element.play();
      } catch (retryErr) {
        this.stopStreamOnly();
        this.started = false;
        const normalized = normalizeSourceError(retryErr);
        this.onLost?.(normalized);
        throw retryErr;
      }
    }
    this.callbackHandle?.cancel();
    this.callbackHandle = attachVideoFrameCallback(this.element, () => {
      for (const cb of this.frameListeners) cb();
    });
    this.element.dispatchEvent(new Event('camera-ready'));
  }

  reconnect(): Promise<void> {
    return this.start();
  }

  onFrame(cb: () => void): () => void {
    this.frameListeners.add(cb);
    return () => this.frameListeners.delete(cb);
  }

  private stopStreamOnly(): void {
    this.callbackHandle?.cancel();
    this.callbackHandle = null;
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.onended = null;
        track.stop();
      }
      this.stream = null;
    }
    this.element.pause();
    this.element.srcObject = null;
  }

  stop(): void {
    this.started = false;
    this.generation++;
    this.stopStreamOnly();
    this.frameListeners.clear();
  }

  dispose(): void {
    this.stop();
    this.onLost = undefined;
    this.element.remove?.();
  }
}

export { RESOLUTION_MAP };
