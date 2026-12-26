# REAL-TIME MOTION LAB — Documentation

Mobile-first browser studio for real-time motion processing. All computation runs locally on the device (WebGL2 primary, Canvas2D fallback). No backend, no upload, no analytics.

## Entry points
- `./index.html` — Studio PWA (7 sections, 13 built-in presets, user presets, recording).
- `./extract.html` — standalone Motion Extract PWA (separate installable app, shared engine).

## Quick start
```bash
npm install
npm run dev        # http://localhost:5173 (Studio), /extract.html (Motion Extract)
npm run verify     # typecheck + unit/integration tests + production build
npm run preview    # serve dist/ on http://localhost:4173
```

## Docs index
| File | Content |
| --- | --- |
| [architecture/overview.md](architecture/overview.md) | Modules, data flow, React isolation |
| [architecture/gpu-pipeline.md](architecture/gpu-pipeline.md) | 10-stage WebGL2 pipeline, shader catalog, context loss |
| [architecture/input-sources.md](architecture/input-sources.md) | Camera, local video, demo source, error handling |
| [architecture/compositor.md](architecture/compositor.md) | Layers, blend modes, effect stack |
| [algorithms/motion-detection.md](algorithms/motion-detection.md) | Differencing, adaptive background, masks, temporal |
| [algorithms/optical-flow.md](algorithms/optical-flow.md) | Dense Horn–Schunck GPU solver |
| [algorithms/regions-and-effects.md](algorithms/regions-and-effects.md) | Connected components, tracker, motion effects |
| [features/ui-and-presets.md](features/ui-and-presets.md) | 7 studio sections, 13 presets, CRUD, persistence |
| [features/extract-pwa.md](features/extract-pwa.md) | Separate Motion Extract PWA and recipes |
| [testing/strategy.md](testing/strategy.md) | Test suite, coverage, browser E2E limitation |
| [PROJECT_STATE.md](../PROJECT_STATE.md) | Final implementation status per §22/§23 |
