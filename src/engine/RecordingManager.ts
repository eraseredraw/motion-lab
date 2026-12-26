import type { RecordingState } from '../core/types';

const CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4',
];

export function getSupportedMimeTypes(): string[] {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return [];
  return CANDIDATES.filter((m) => MediaRecorder.isTypeSupported(m));
}

export function pickMimeType(preferred?: string): string | null {
  const supported = getSupportedMimeTypes();
  if (preferred && supported.includes(preferred)) return preferred;
  return supported[0] ?? null;
}

export function buildFilename(ext: string, prefix = 'motionlab'): string {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;
  return `${prefix}-${stamp}.${ext.replace(/^\./, '')}`;
}

export interface RecordOptions {
  fps: number;
  bitsPerSecond: number;
  mimeType?: string;
  audioTracks?: MediaStreamTrack[];
}

export class RecordingManager {
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private state: RecordingState = {
    active: false, paused: false, elapsedMs: 0, mimeType: '', sizeBytes: 0, error: null,
  };
  private onState?: (s: RecordingState) => void;
  private pendingResolve: ((blob: Blob) => void) | null = null;
  private pendingReject: ((err: Error) => void) | null = null;

  constructor(onState?: (s: RecordingState) => void) { this.onState = onState; }

  getState(): RecordingState { return { ...this.state }; }
  getSupportedMimeTypes(): string[] { return getSupportedMimeTypes(); }

  private emit(patch: Partial<RecordingState>): void {
    this.state = { ...this.state, ...patch };
    this.onState?.({ ...this.state });
  }

  start(canvas: HTMLCanvasElement, options: RecordOptions): void {
    if (this.state.active) throw new Error('Recording already active');
    if (typeof MediaRecorder === 'undefined') {
      const err = 'MediaRecorder is not supported in this browser';
      this.emit({ error: err });
      throw new Error(err);
    }
    const cap = (canvas as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }).captureStream;
    if (typeof cap !== 'function') {
      const err = 'Canvas captureStream is unavailable in this browser';
      this.emit({ error: err });
      throw new Error(err);
    }
    const mimeType = pickMimeType(options.mimeType);
    if (!mimeType) {
      const err = 'No supported video recording codec found on this device';
      this.emit({ error: err });
      throw new Error(err);
    }
    const stream = cap.call(canvas, Math.max(1, Math.min(60, options.fps)));
    for (const track of options.audioTracks ?? []) {
      if (track.readyState === 'live') stream.addTrack(track);
    }
    this.stream = stream;
    this.chunks = [];
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: Math.max(200_000, options.bitsPerSecond),
      });
    } catch (err) {
      stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
      const msg = err instanceof Error ? err.message : 'MediaRecorder initialization failed';
      this.emit({ error: msg });
      throw new Error(msg);
    }
    this.recorder = recorder;
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) {
        this.chunks.push(e.data);
        this.emit({ sizeBytes: this.state.sizeBytes + e.data.size });
      }
    };
    recorder.onerror = (e) => {
      const msg = (e as Event & { error?: Error }).error?.message ?? 'Recording error';
      this.emit({ error: msg, active: false });
      this.pendingReject?.(new Error(msg));
      this.cleanup();
    };
    recorder.onstop = () => {
      const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(this.chunks, { type: mimeType });
      this.cleanup();
      this.emit({ active: false, paused: false, elapsedMs: 0, mimeType: `${mimeType} (.${ext})` });
      this.pendingResolve?.(blob);
      this.pendingResolve = null;
      this.pendingReject = null;
    };
    this.startedAt = performance.now();
    recorder.start(250);
    this.emit({ active: true, paused: false, error: null, mimeType, sizeBytes: 0, elapsedMs: 0 });
    this.timer = setInterval(() => {
      if (this.state.active) this.emit({ elapsedMs: performance.now() - this.startedAt });
    }, 250);
  }

  pause(): void {
    if (this.recorder?.state === 'recording') {
      this.recorder.pause();
      this.emit({ paused: true });
    }
  }

  resume(): void {
    if (this.recorder?.state === 'paused') {
      this.recorder.resume();
      this.emit({ paused: false });
    }
  }

  stop(): Promise<Blob> {
    if (!this.recorder || !this.state.active) return Promise.reject(new Error('No active recording'));
    return new Promise<Blob>((resolve, reject) => {
      this.pendingResolve = resolve;
      this.pendingReject = reject;
      this.recorder!.stop();
    });
  }

  private cleanup(): void {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.stream) {
      // Only stop tracks created by captureStream, not external audio tracks
      for (const t of this.stream.getVideoTracks()) t.stop();
      this.stream = null;
    }
    this.recorder = null;
  }

  dispose(): void {
    if (this.state.active && this.recorder?.state !== 'inactive') {
      try { this.recorder?.stop(); } catch { /* ignore */ }
    }
    this.cleanup();
  }
}
