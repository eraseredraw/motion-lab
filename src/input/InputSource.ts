export interface InputSource {
  readonly kind: 'demo' | 'camera' | 'video' | 'screen' | 'webrtc' | 'sequence';
  readonly element: HTMLVideoElement | HTMLCanvasElement;
  readonly label: string;
  readonly hasAudio: boolean;
  readonly width: number;
  readonly height: number;
  readonly frameRate: number;
  readonly canSeek: boolean;
  readonly canSwitchCamera: boolean;
  start(): Promise<void>;
  stop(): void;
  dispose(): void;
  onFrame(cb: () => void): () => void;
  getAudioTracks(): MediaStreamTrack[];
}

export interface VideoFrameCallbackHandle {
  cancel(): void;
}

export function attachVideoFrameCallback(
  video: HTMLVideoElement,
  callback: (now: number, metadata?: VideoFrameCallbackMetadata) => void,
): VideoFrameCallbackHandle {
  const rvfc = (video as HTMLVideoElement & {
    requestVideoFrameCallback?: (cb: (now: number, metadata: VideoFrameCallbackMetadata) => void) => number;
    cancelVideoFrameCallback?: (id: number) => void;
  }).requestVideoFrameCallback;
  const cvfc = (video as HTMLVideoElement & { cancelVideoFrameCallback?: (id: number) => void }).cancelVideoFrameCallback;

  if (typeof rvfc === 'function') {
    let id = 0;
    let active = true;
    const loop = (now: number, meta: VideoFrameCallbackMetadata) => {
      if (!active) return;
      callback(now, meta);
      id = rvfc.call(video, loop);
    };
    id = rvfc.call(video, loop);
    return { cancel: () => { active = false; if (cvfc) cvfc.call(video, id); } };
  }

  // rAF fallback for browsers without requestVideoFrameCallback
  let active = true;
  let lastTime = -1;
  const tick = (now: number) => {
    if (!active) return;
    if (video.readyState >= 2 && video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      callback(now);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return { cancel: () => { active = false; } };
}

export function normalizeSourceError(err: unknown): { code: string; message: string } {
  const name = err instanceof Error ? err.name : 'UnknownError';
  const message = err instanceof Error ? err.message : String(err);
  const map: Record<string, string> = {
    NotAllowedError: 'Camera permission denied. Allow access in browser settings and retry.',
    PermissionDeniedError: 'Camera permission denied.',
    NotFoundError: 'No camera device found on this device.',
    DevicesNotFoundError: 'No camera device found on this device.',
    NotReadableError: 'Camera is busy or blocked by another application.',
    TrackStartError: 'Camera track failed to start.',
    OverconstrainedError: 'Requested camera resolution or frame rate is not supported.',
    SecurityError: 'Camera requires a secure context (HTTPS or localhost).',
    AbortError: 'Camera start was aborted.',
  };
  return { code: name, message: map[name] ?? message };
}
