# Studio UI, Presets & Persistence

## 7 sections (`src/app/App.tsx`)
| Tab | Contents |
| --- | --- |
| Studio | Live preview stage, source selector, camera/video controls, backend & metrics badge |
| Motion | Processing mode, differencing, background model, mask, temporal, optical flow |
| Effects | 11 motion effects + glow/outline/particle tuning |
| Layers | Layer stack (add/remove/reorder/toggle, inline `D0–D7` delay stepper), source, opacity, blend mode, transform, delay, per-layer color/effects |
| Presets | 13 built-in presets, save/load/rename/delete user presets, JSON import/export |
| Export | PNG/JPEG snapshot, WebM/MP4 recording with pause/resume and audio toggle, region overlay toggle |
| Settings | Resolution scale, power mode, adaptive quality, mirror, audio, reset background/settings |

## Built-in presets (13, `src/core/defaults.ts`)
`classic-difference`, `negative-motion`, `high-contrast-motion`, `white-motion`, `black-motion`, `rgb-ghost`, `long-exposure`, `motion-trails`, `motion-glow`, `motion-silhouette`, `neon-motion`, `optical-flow`, `experimental`.

## Persistence (`src/core/persistence.ts`)
- `motionlab.presets.v2` — user presets only (`builtin: false`); built-ins are always reconstructed from code.
- `motionlab.session.v2` — `{ settings, layers, activePresetId }` debounced 350 ms after changes.
- `sanitizeSettings` / `sanitizeLayers` clamp every numeric field, validate enum strings, and coerce array lengths on load/import so corrupt storage can never crash the renderer.
- `upsertPreset` refuses to overwrite a built-in ID: if the ID collides with a built-in, a distinct `user-<id>-<timestamp>` ID is generated.
- `deletePreset` keeps all built-ins and removes only the matching user preset.
- `exportPresets` / `importPresets` handle `motionlab-presets` v2 JSON (up to 100 imported presets, fresh IDs).

## PWA shell
`public/manifest.webmanifest` (studio), `public/extract-manifest.webmanifest` (extract), `public/sw.js` shell cache `motionlab-shell-v3`. Service worker caches app shell and static assets, never caches or transmits camera/video streams or exported blobs. Navigation fallback is keyed by exact request pathname so offline `/extract.html` returns the extract app, not the studio.
