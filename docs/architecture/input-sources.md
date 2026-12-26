# Input Sources

`InputSource` contract: `kind`, `element`, `label`, `width`, `height`, `frameRate`, `hasAudio`, `canSeek`, `canSwitchCamera`, `getAudioTracks()`, `onFrame(cb)`, `start()`, `stop()`, `dispose()`.

## CameraManager
- Creates a muted, autoplay, `playsinline`, `crossOrigin = 'anonymous'` `<video>` plus `srcObject` from `getUserMedia`.
- Constraints: `facingMode` (`user`/`environment`), `resolution` (`low`/`medium`/`high`/`ultra` → `RESOLUTION_MAP`), `frameRate`, optional `deviceId`.
- `setConstraints` first tries `track.applyConstraints`; on overconstraint for resolution it restarts with ideal constraints. Frame-rate failures are ignored. Facing/device changes restart the stream.
- `switchCamera()` toggles facingMode and restarts.
- Generation counter `this.generation` guards against stale `getUserMedia` resolutions: if a newer start happened, the late stream's tracks are immediately stopped.
- `track.onended` emits `TrackEnded`; `stop()` nulls `onended` before stopping tracks so intentional stops do not fire loss notifications.
- Frame callbacks: `requestVideoFrameCallback` loop when available, rAF fallback when `readyState >= 2` and `currentTime` changed.

## Error normalization (`normalizeSourceError`)
Maps DOMException names to user-facing messages: `NotAllowedError`, `PermissionDeniedError`, `NotFoundError`, `DevicesNotFoundError`, `NotReadableError`, `TrackStartError`, `OverconstrainedError`, `SecurityError`, `AbortError`. Missing `navigator.mediaDevices` emits `{ code: 'SecurityError', message: 'Camera API unavailable. Use HTTPS or localhost.' }`. On `getUserMedia` rejection, one relaxed retry (`{ facingMode: { ideal } }`) is attempted before reporting the normalized error.

## VideoSourceManager
- Loads a local `File` via `URL.createObjectURL`; waits for `loadeddata` or `error` (`VideoDecodeError`); estimates FPS (60 with `requestVideoFrameCallback`, else 30); plays and attaches frame callbacks.
- Controls: `play`, `pause`, `seek` (clamped to `[0, duration - 0.001]`), `setPlaybackRate` (0.1–4), `stepFrame` (pauses, seeks by ±1/fps, waits for `seeked` or rvfc, then notifies frame listeners).
- `stop()` revokes the object URL and removes `src`; `dispose()` clears listeners.

## DemoSource
Synthetic animated canvas source used for zero-permission startup and automated testing; always available as fallback when camera/video fails.

## Engine source transitions
`setSource` stops active recording if needed, unsubscribes frame listeners, stops all input managers, resets monitor/adaptive/tracker and background model, then starts the requested source. Failures emit `source` and `error` events and return `null` without crashing the engine. On success, `SourceCapabilities` is emitted.
