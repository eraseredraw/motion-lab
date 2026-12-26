# Motion Extract PWA

## Standalone app
`extract.html` + `src/extract/main.tsx` + `src/extract/ExtractApp.tsx` build into a separate Vite entry (`dist/extract.html`) with its own manifest (`extract-manifest.webmanifest`), icons (`extract-192.png`, `extract-512.png`, `extract-maskable-512.png`) and title. It shares the same `useEngine` hook and `Engine` instance type, so GPU/Canvas2D processing, camera/video input, recording and persistence are identical to the Studio.

## Four tabs
- **Extract** — recipe selector, source picker, live stage, quick controls.
- **Layers** — full `LayersPanel` compositor (same as Studio): add/remove/reorder layers, per-layer source, blend mode and inline temporal delay (`D0`–`D7`), so the delay-stack motion extractor works here too.
- **Tune** — fine-grained motion, effect, color and flow controls.
- **Output** — export format, recording settings, engine health.

## Recipes (`src/extract/recipes.ts`)
Each recipe applies a partial `EngineSettings` patch (`updateSettings`) plus a dedicated delayed layer stack (`updateLayers`) followed by `resetBackground()`:
| ID | Label | Key settings | Layer stack |
| --- | --- | --- | --- |
| `mask` | Motion Mask | difference, binary mask, threshold 0.25, effects off | Source D0 + Mask D0 + Difference D1 |
| `silhouette` | Silhouette | background, soft mask, silhouette 0.9, outline 0.8, neonMotion 0.6 | Background D0 + Mask D0/D1/D2 |
| `trails` | Temporal Trails | difference, grayscale, trails 0.75, feedback 0.65, decay 0.92 | Source D0 + Difference D0/D1/D2/D3 |
| `flow` | Optical Flow | flow mode, color display, flowGain 4 | Source D0 + Flow D0 + Difference D1 |
| `echo` | RGB Echo | difference, frameDelay 2, channelDelay 3, channelSeparation 0.008, rgbMotion 0.9 | Source D2 + Difference D0/D2/D4 |

Recipes are extracted into a pure module so they can be verified without mounting React/CSS in tests.
