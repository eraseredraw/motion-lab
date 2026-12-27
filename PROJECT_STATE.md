# PROJECT STATE — REAL-TIME MOTION LAB v2.0.0

Date: 2026-12-26. All work local, no network services or external assets at runtime.

## §22 Implementation Checklist — VERIFIED

| # | Area | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Project scaffold (Vite + React 19 + TS, 2 HTML entries) | DONE | `package.json`, `vite.config.ts`, `index.html`, `extract.html` |
| 2 | Core types & sanitization | DONE | `src/core/types.ts`, `src/core/defaults.ts`; `core.test.ts` |
| 3 | EventBus, typed events | DONE | `src/core/eventBus.ts`; `core.test.ts` |
| 4 | Persistence (presets + session, built-ins immutable) | DONE | `src/core/persistence.ts`; `persistence.test.ts` |
| 5 | WebGL2 renderer, 14 GLSL ES 3.00 shaders, 10-stage pipeline | DONE | `src/gl/*`; `gl.test.ts` (structure + fake-GL compile/link) |
| 6 | GPU resource lifecycle (textures, FBOs, programs, context loss) | DONE | `TextureManager`, `FramebufferManager`, `ShaderManager`, `WebGLRenderer` |
| 7 | Canvas2D CPU fallback with motion/effects/color parity | DONE | `src/canvas/Canvas2DRenderer.ts`; `engine.test.ts` |
| 8 | Input sources: camera, local video, demo | DONE | `src/input/*`; `input.test.ts` |
| 9 | Camera error normalization, constraint relaxation, stale generation guard | DONE | `CameraManager.ts`, `InputSource.ts`; `input.test.ts` |
| 10 | Motion detection: diff, adaptive Gaussian background, masks, temporal | DONE | `src/gl/shaders.ts`, `Canvas2DRenderer.ts`; `docs/algorithms/motion-detection.md` |
| 11 | Dense Horn–Schunck optical flow (GPU) + 4 display modes | DONE | `flowGradient`, `flowSolve`, `color` shader |
| 12 | 12-layer compositor, 12 blend modes, transforms, delays | DONE | `layer` shader, `Canvas2DRenderer.ts` |
| 13 | 11-effect motion stack + color grading + curve LUTs | DONE | `effects`, `color` shaders |
| 14 | Connected components + region tracker + overlay canvas | DONE | `src/motion/regions.ts`, `Engine.drawRegionOverlay`; `regions.test.ts` |
| 15 | Performance monitor + adaptive quality controller | DONE | `src/engine/PerformanceMonitor.ts`; `regions.test.ts` |
| 16 | Snapshot PNG/JPEG + MediaRecorder with pause/resume/audio | DONE | `ExportManager.ts`, `RecordingManager.ts`; `recording.test.ts` |
| 17 | Studio UI: 7 tabs (Studio, Motion, Effects, Layers, Presets, Export, Settings) | DONE | `src/app/App.tsx`, `src/features/*`, `src/components/Controls.tsx` |
| 18 | 13 built-in presets + user preset CRUD + JSON import/export | DONE | `src/core/defaults.ts`, `persistence.ts`, `features/PresetsPanel.tsx` |
| 19 | Standalone Motion Extract PWA: 4 tabs, 5 recipes with layer stacks, own manifest/icons | DONE | `src/extract/*`, `public/extract-manifest.webmanifest`; `engine.test.ts` |
| 20 | PWA shell: 2 manifests, service worker, 6 generated PNG icons | DONE | `public/*`, `dist/icons/*` |
| 21 | Documentation (12 files) | DONE | `docs/**` + this file |
| 22 | Verification: typecheck, 53 tests (incl. control audit), production build, preview HTTP checks | DONE | see §23, §24 |

## §26 Full Verification & "Everything Broken" Fix (2026-12-27)

User report: "скттингс не работают, камерв не рвботает слои не добавляются, сыро очень" / "проверь все".

Root causes found:
1. **Canvas2D fallback crash**: `WebGLRenderer` binds `webgl2` to the canvas before shader validation; on fallback, `Canvas2DRenderer` called `canvas.getContext('2d')` on the same element → `null` → `Engine` constructor threw → `settings === null` → every panel returned `null` (empty UI, dead controls). Fixed by swapping in a fresh DOM `<canvas>` and notifying `useEngine` via `onCanvasReplaced`; `useEngine` now seeds settings/layers even if engine init fails.
2. **`localhost` IPv6**: preview bound IPv4-only; browsers resolving `localhost` → `::1` failed. Preview now `--host ::` (dual-stack).
3. **Stale service worker cache**: SW cache bumped `v3` → `v4`; added **Clear Cache & Reload** in Settings (unregisters SW + clears caches + reloads).
4. **Hidden camera error**: demo fallback emitted `source` with `error: null`, wiping the camera error banner. `useEngine` now preserves the error on fallback and clears it only on explicit `selectSource`.
5. **Raw DOM error text**: `Engine.setSource` used raw `err.message`; now uses `normalizeSourceError(err)` (helpful guidance).
6. **Diagnostics collapsed**: Settings → Diagnostics now open by default (Secure Context / Camera API / Permission / Camera Track).

Verification:
- `npm run verify` PASS: typecheck, 11 test files / 57 tests, production build.
- New `tests/unit/camera-ui.test.ts` reproduces and verifies all reported symptoms on full `App`: settings diagnostics + interactive slider, camera stream acquisition + DOM video attachment, camera denial error banner + demo fallback + clear on Use Demo, add/rename/step layer delay.
- **Production bundle smoke test** (`dist/assets/studio-*.js` and `dist/assets/extract-*.js` loaded in happy-dom): both mount, 7 / 4 tabs, diagnostics & Clear Cache & Reload present, Layers 4 → 5 on `+ Add Layer`.
- Preview HTTP: IPv4 `127.0.0.1`, IPv6 `localhost`, `/extract.html`, `/sw.js`, hashed assets — all 200.
- Real headless Chromium still unavailable in this environment (GPU process exits with code 5); see §23.

## §25 Camera Reliability & Diagnostics Fix (2026-12-27)

User report: "не работает камера". Fixes applied:
- `CameraManager` throws a real `Error` with `name = 'SecurityError'` (previously a plain object, so `err.name` was undefined in `Engine.setSource`); message now surfaces in UI.
- Hidden `<video>` attached to `document.body` (required by iOS Safari/mobile browsers for inline `play()`), removed on `dispose()`.
- `play()` retries once after 120 ms on mobile `AbortError`; failed `play()` releases the MediaStream tracks.
- `getUserMedia` no longer re-prompts after `NotAllowedError` / `PermissionDeniedError` / `SecurityError` / `AbortError` / `NotReadableError`; still relaxes constraints once on `OverconstrainedError`.
- `Engine.setSource` guarded by `sourceGeneration` (prevents a late camera start from overriding a newer source) and falls back to the demo source on failure so the stage never goes black.
- `useCameraDiagnostic` + visible banners in `StudioPanel`, `ExtractApp`, `SettingsPanel`: secure-context / Camera API / permission state, exact error, "Retry Camera" and "Use Demo" buttons, Camera Track stat.
- Preview server bound to `0.0.0.0` (config default; earlier CLI `--host 127.0.0.1` override removed) so LAN devices can load the app; camera still requires HTTPS or localhost per browser rules.
- `npm run verify` PASS (10 files, 53 tests); preview `/`, `/extract.html`, `/manifest.webmanifest`, `/sw.js` and LAN IP all 200.

## §24 Layer Delay Stack Fix (2026-12-26)

Root cause: `WebGLRenderer.diffRing` / `maskRing` were allocated but never written, so delayed `difference` / `mask` layers sampled empty FBOs; `Canvas2DRenderer` ignored `layer.delay` for every source except `raw` and had an off-by-one in `at(0)`; `settings.frameDelay` was not wired into either renderer.

Fix:
- `diff` and `mask` now write directly into their current ring slot; lazy `bgRing`, `temporalRing`, `flowRing` allocated only when a delayed layer uses those sources; all 6 layer sources respect `delay` up to `historyDepth - 1` (default 8 → D0–D7).
- `settings.frameDelay` shifts the shared input history before all processor stages; `channelDelay`, `effects` history taps and Canvas2D `h1/h2` follow the same offset.
- Canvas2D stores per-frame `{raw, diff, mask, bg, temporal, flow}` snapshots in an indexed ring (no off-by-one).
- `defaultLayers()` + `DEFAULT_SETTINGS.frameDelay = 0`; `PresetsPanel` "Reset Defaults" now restores layers too; `Engine.setLayers` no-op DAG stub removed.
- Extract recipes now apply dedicated delayed layer stacks via `updateLayers`; `applyRecipe` clears stale delay/channel settings before applying the patch.
- New tests: delayed `difference` layer, global `frameDelay`, recipe layers validity, resetSettings layers, full panel control audit (`tests/unit/panels.test.ts`), Extract recipe → layer stack interaction. `npm run verify` PASS (10 files, 53 tests).

## §23 Final Verification Report

### Commands
- `npm run typecheck` — **PASS** (0 errors across `src/` and `tests/`)
- `npm test` — **PASS** (10 test files, 53 tests, 0 failures)
- `npm run build` — **PASS** (63 modules, 2 HTML entries, gzip: studio JS 7.09 kB, extract JS 4.16 kB, shared PWA chunk 97.09 kB)
- `npm run verify` — **PASS** (all of the above)

### Preview server (`http://127.0.0.1:4173`)
| Path | Status | Bytes |
| --- | --- | --- |
| `/` | 200 | 1271 |
| `/extract.html` | 200 | 1273 |
| `/manifest.webmanifest` | 200 | 741 |
| `/extract-manifest.webmanifest` | 200 | 778 |
| `/sw.js` | 200 | 2022 |
| `/icons/icon-192.png` | 200 | 45687 |
| `/icons/extract-512.png` | 200 | 74895 |

### Bugs found & fixed during verification
1. `deletePreset` filter inverted (`!p.builtin || p.id !== id`) deleted all user presets except the requested one — changed to `p.builtin || p.id !== id`.
2. `upsertPreset` could overwrite a built-in preset ID with a user preset, effectively removing the built-in — now assigns a unique `user-<id>-<ts>` ID instead.
3. `CameraManager.start()` dereferenced `navigator` without a guard — added `typeof navigator === 'undefined'` check for non-browser contexts.
4. `public/sw.js` navigation fallback cached every route under `./index.html`, breaking offline `/extract.html` — now keyed by exact request pathname.
5. Fake-GL compile-error test harness compared shader labels instead of per-shader issues; updated to track `CompileIssue[]` per shader object.

### Known limitations
- **Real headless browser E2E not run**: Playwright's expected `chromium_headless_shell-1260` is missing; the available `chromium_headless_shell-1255` (159.0.8154.6) launches but `browser.newPage()` crashes (`GPU process exited unexpectedly: exit_code=5` / `GPU process isn't usable. Goodbye.`) even with `--disable-gpu`, `--no-zygote`, `--single-process` and SwiftShader flags. GPU GLSL compilation and real `getUserMedia`/`MediaRecorder` behavior are verified via fake-WebGL2 / happy-dom integration tests and static GLSL structural validation, not in a live Chromium process. Browser smoke test `tests/e2e/smoke.mjs` is provided for environments with working Chromium.
- Canvas2D fallback caps source at 240 px width; `particles`, `vectors` flow display and full iterative optical flow are WebGL2-only.
- Camera requires HTTPS or localhost (browser security rule); on insecure origins the app shows an actionable `SecurityError` message and falls back to demo/video sources.
