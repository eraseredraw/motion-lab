# Compositor: Layers, Blend Modes & Effects

## Layer model (`src/core/types.ts`)
```ts
interface Layer {
  id, name, enabled,
  source: 'raw' | 'difference' | 'mask' | 'background' | 'temporal' | 'flow',
  opacity, blendMode, transform: { x, y, scale, rotation },
  delay, invert, brightness, contrast, redIntensity, greenIntensity, blueIntensity,
  effects: Partial<Record<EffectId, number>>,
}
```
Layers form a flat ordered stack — sources are processor outputs, never other layers, so cycles are impossible. `Engine.setLayers` deep-clones the array via `cloneLayers`.

## Blend modes (12)
`normal`, `difference`, `exclusion`, `multiply`, `screen`, `overlay`, `add`, `subtract`, `lighten`, `darken`, `maximum`, `minimum`. `BLEND_MODES` in `defaults.ts` is the single source of truth shared by GLSL `layer` shader, Canvas2D `blendChannel`, and UI select options.

## Per-layer processing
`delay` selects a historical frame from the per-source delay rings (`history`, `diffRing`, `maskRing`, plus lazy `bgRing`/`temporalRing`/`flowRing` for delayed background/temporal/flow layers), clamped to `historyDepth - 1`. `settings.frameDelay` shifts the whole input pipeline by N frames before per-layer delays are added. `transform` applies translation, scale and rotation around center. `uRGB` scales channels; `invert`, `brightness` and `contrast` adjust values; local effects `neonMotion`, `outline`, `silhouette`, `rgbMotion` are applied inside the `layer` shader. Result blends with the accumulated framebuffer at `opacity`.

## Global motion effects (`effects: Record<EffectId, number>`, 0–1)
| Effect | Mechanism |
| --- | --- |
| `glow` | blurred mask boosted by `glowIntensity` |
| `trails` | max with temporal accumulator, also fed into temporal pass |
| `echo` | delayed history frames 1 and 2 added |
| `ghosting` | blend with previous frame |
| `motionBlur` | average of current + history 1 and 2 |
| `neonMotion` | mask-weighted neon color boost |
| `rgbMotion` | flow-driven RGB channel separation |
| `outline` | edge of blurred mask, thickness from `outlineThickness` |
| `silhouette` | dark silhouette inside mask |
| `particles` | procedural time-driven sparkles seeded by mask and `particleDensity` |
| `temporalFeedback` | temporal accumulator feedback, also used in temporal pass |

When all effect values are ≤ 0.001, the effects pass is a straight `copy` (zero extra cost).

## Canvas2D parity
`Canvas2DRenderer` implements the same stages in CPU JavaScript with `Float32Array` buffers, `boxBlur`, LUT-based curves, `blendChannel` and `createImageData`/`putImageData`. Source is capped at `MAX_W` (240 px) to keep mobile CPU fallback interactive.
