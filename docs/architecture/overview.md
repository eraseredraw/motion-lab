# Architecture Overview

## Principle
The computation engine is framework-independent TypeScript. React only renders controls and subscribes to `EventBus`; the animation loop runs on `requestAnimationFrame` and never triggers React re-renders per frame.

## Module layout
```
src/
  core/       types.ts, defaults.ts, eventBus.ts, persistence.ts
  gl/         WebGLRenderer.ts, ShaderManager.ts, FramebufferManager.ts, TextureManager.ts, shaders.ts
  canvas/     Canvas2DRenderer.ts (CPU fallback)
  input/      InputSource.ts, CameraManager.ts, VideoSourceManager.ts, DemoSource.ts
  motion/     regions.ts (connected components, tracker, grayscale downsample)
  engine/     Engine.ts, RecordingManager.ts, ExportManager.ts, PerformanceMonitor.ts
  app/        App.tsx (studio shell)
  features/   7 panel components
  extract/    ExtractApp.tsx, recipes.ts, main.tsx, extract.css
  hooks/      useEngine.ts
  components/ Controls.tsx
  services/   download.ts, pwa.ts
```

## Engine API (`src/engine/Engine.ts`)
- Construction: `new Engine({ canvas, overlayCanvas?, forceCanvas2D?, autoStartDemo? })`; loads saved session, creates renderer (WebGL2 with automatic Canvas2D fallback), input managers and recorder, starts rAF loop.
- Settings/layers: `setSettings`, `resetSettings`, `setLayers`, `loadPreset`, `resetBackground`.
- Sources: `setSource(kind, options)`, `switchCamera`, `setCameraConstraints`, `stopSource`, `videoControl`.
- Output: `snapshot`, `startRecording`, `pauseRecording`, `resumeRecording`, `stopRecording`.
- Observability: `bus.on('metrics' | 'source' | 'recording' | 'settings' | 'layers' | 'error' | 'backend', cb)`, `getMetrics`, `getBackend`, `validateShaders`, `loseContextForTest`.
- Teardown: `dispose()` cancels rAF, releases all tracks/textures/framebuffers, clears listeners and debounced session save.

## Frame flow
1. `InputSource.onFrame` or rAF loop marks `dirty`.
2. `Engine.processFrame(now)` calls `renderer.render(sourceElement, settings, layers, timeSec)`.
3. When `regionsEnabled`, reads downsampled mask (GPU `readPixels` 64×48 or CPU `getImageData`) and runs `extractRegions` + `RegionTracker`.
4. `drawRegionOverlay` draws boxes/IDs on the separate overlay canvas (does not pollute exported frame).
5. `PerformanceMonitor` records frame/process/render timings; `AdaptiveQualityController` adjusts effective scale; `bus.emit('metrics')` throttled to ~180 ms.

## Performance & adaptive quality
`effectiveScale = clamp(resolutionScale * powerModeFactor * adaptiveLevel, 0.2, 1)`, where factors are low 0.7 / balanced 0.9 / high 1.0 and max output dimension is 720 / 960 / 1280. Adaptive level drops on sustained low FPS and recovers when headroom returns.
