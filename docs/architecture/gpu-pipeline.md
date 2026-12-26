# GPU Pipeline (WebGL2)

## Renderer initialization
`WebGLRenderer` requests `webgl2` with `{ alpha: false, antialias: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' }`. It installs `webglcontextlost` / `webglcontextrestored` listeners; `ShaderManager.validateAll()` compiles all 14 shaders at startup — any failure triggers Engine fallback to Canvas2D.

## Resource managers
- `ShaderManager`: compiles/links GLSL ES 3.00 programs, caches uniform locations, exposes `use(name)`, `f1/f2/f3/f4/i1/mat3/tex`, `validateAll()`, `getErrors()`, `dispose()`.
- `TextureManager`: tracks every `WebGLTexture`; `upload` sets `UNPACK_FLIP_Y_WEBGL`, `dispose` deletes all textures.
- `FramebufferManager`: ping-pong render targets (`ensure(target, width, height)`), color attachment check, `dispose`.

## 10-stage render pass (`WebGLRenderer.render`)
1. **input** — upload video/canvas to RGBA texture, mirror flip, render into current history ring slot.
2. **diff** — weighted RGB absolute difference vs `at(1)`, threshold, noise reduction, optional normalization.
3. **background** — adaptive Gaussian mean/variance (`bgUpdateMean`, `bgUpdateVar`, `bgSubtract`); skipped (copies diff) when not needed by mode or layers.
4. **mask** — binary / grayscale / inverted / soft threshold + smoothing; stored in `maskTarget` and `maskRing`.
5. **temporal** — decay + trails + feedback accumulation (`temporalA`/`temporalB` ping-pong).
6. **optical flow** — low-res gradient + iterative Jacobi solve (only when mode/display/effects require it).
7. **blur** — separable horizontal/vertical Gaussian blur of mask for glow.
8. **layer** — sequential compositing of enabled layers with 12 blend modes, transforms, per-layer RGB gain and local effects.
9. **effects** — 11-effect motion stack (glow, trails, echo, ghosting, motionBlur, neonMotion, rgbMotion, outline, silhouette, particles, temporalFeedback).
10. **color** — curve LUTs (256×1 RGBA), channel delay/separation/mix, exposure, levels, gamma, contrast, saturation, hue, invert, flow visualization → default framebuffer.

Ring buffers (`history`, `diffRing`, `maskRing`, plus lazy `bgRing`/`temporalRing`/`flowRing` when a layer uses those sources with delay > 0; depth 2–8) advance `head` after each frame. `diff` and `mask` write directly into their current ring slots, so any layer can sample past motion frames. `readMaskGrid(w,h)` renders the mask into a small FBO and calls `readPixels` for region analysis.

## Shader catalog (`src/gl/shaders.ts`, 14 programs)
`copy`, `input`, `blur`, `diff`, `bgUpdateMean`, `bgUpdateVar`, `bgSubtract`, `mask`, `flowGradient`, `flowSolve`, `temporal`, `layer`, `effects`, `color`. Fullscreen triangle vertex shader `FULLSCREEN_VERT`; all fragments start with `#version 300 es`, declare `out vec4 fragColor`, and use `precision highp float`.

## Context loss
`webglcontextlost` sets `contextLost = true`, emits error `WebGLContextLost`, and pauses render work. `webglcontextrestored` clears the flag, resets background model (`resetBackground()`), marks frame dirty and emits `backend: 'webgl2'`. `TextureManager`/`FramebufferManager` re-create resources on next render since GL objects are invalidated by the browser.
