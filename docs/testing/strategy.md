# Testing Strategy

## Commands
```bash
npm run typecheck   # tsc --noEmit (src + tests)
npm test            # vitest run (10 files, 53 tests)
npm run build       # typecheck + vite build (2 HTML entries)
npm run verify      # all three
```

## Unit & integration suite (`tests/unit/`)
| File | Coverage |
| --- | --- |
| `core.test.ts` | `clamp`, `sanitizeSettings`, `sanitizeLayers`, `DEFAULT_SETTINGS`, 13 built-in presets, `EventBus` |
| `persistence.test.ts` | preset CRUD (built-ins immutable), import/export, session save/load, storage-unavailable fallback |
| `gl.test.ts` | 14 GLSL ES 3.00 shaders structure, `ShaderManager.validateAll` on fake WebGL2, compile-error reporting, texture upload with `UNPACK_FLIP_Y_WEBGL`, framebuffer/target lifecycle |
| `input.test.ts` | `normalizeSourceError`, SecurityError, constraint relaxation, camera stream/switch/track-loss/stale-generation, rAF frame callback fallback |
| `recording.test.ts` | MIME selection, filename generation, start/pause/resume/stop, duplicate/missing API errors, recorder error rejection |
| `regions.test.ts` | `downsampleToGray`, connected components, `RegionTracker` matching and velocity, adaptive quality |
| `engine.test.ts` | Canvas2D motion detection, mirror/invert/glow, Engine lifecycle (settings/layers/presets/snapshot/regions/dispose), source error resilience, delayed layer stack, global `frameDelay`, 5 extract recipes with delayed layer stacks |
| `app.test.ts` | Full `App` + `ExtractApp` interactive happy-dom tests: tabs, layer add/delay, Studio source/mode, Extract recipe → layer stack |
| `ui.test.ts` | `LayersPanel` add/remove/inline `D0`–`D7` delay stepper |
| `panels.test.ts` | Control audit: every button, slider, toggle and select in all 7 panels triggers an API call or DOM state change; Export MIME select feeds recording options |

`tests/unit/helpers/dom.ts` provides lightweight fakes (`FakeCanvas`, `FakeVideo`, `FakeMediaStream`, `FakeTrack`, `FakeEventTarget`, `installDom`/`uninstallDom`) with rAF timer cleanup so no timers leak between tests.

## Browser E2E
`tests/e2e/smoke.mjs` exists for real-browser checks, and `@playwright/test` is installed. Full headless browser verification was **not possible in this environment**: Playwright's expected `chromium_headless_shell-1260` is missing; the available `chromium_headless_shell-1255` (159.0.8154.6) launches but `browser.newPage()` crashes with `GPU process exited unexpectedly: exit_code=5` / `GPU process isn't usable. Goodbye.` even with `--disable-gpu`, `--no-zygote`, `--single-process` and SwiftShader flags. DOM/GPU behavior is therefore verified through the fake-WebGL2 / happy-dom integration suite plus `curl` checks against the built `dist/` preview server:
- `/`, `/extract.html`, `/manifest.webmanifest`, `/extract-manifest.webmanifest`, `/sw.js`, `/icons/*` all return HTTP 200 with expected sizes.
- No external CDN or runtime network dependency in built assets.

## Known limitations
- Real GLSL compilation is validated structurally in unit tests; actual GPU compilation requires a browser/WebGL2 context.
- `particles` and `vectors` flow display are GPU-only (Canvas2D fallback omits them).
