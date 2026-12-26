# Motion Detection Algorithms

## Frame differencing (`diff` shader, CPU equivalent in Canvas2D)
For each pixel: `d = |cur - prev| * diffSensitivity` per channel, luminance `l = 0.2126r + 0.7152g + 0.0722b`.
- Normalized mode (`diffNormalize`): gain `s = min(1/max(0.15, l), 6)`, gate `clamp((l - diffThreshold)/0.12)`, channels multiplied by `s * gate`.
- Linear mode: `clamp((channel - diffThreshold)/0.15)`.
- `diffNoiseReduction` applies a 3×3 / 5×5 box blur. `diffSmoothing` smooths the resulting mask.

## Adaptive Gaussian background model
Per-pixel mean `μ` and variance `σ²` initialized from the first frame (`μ = cur`, `σ² = 0.02`). Each frame:
- `z = |cur - μ| / (2.5√σ² + 0.045)` per channel, `maxZ = max(z_r, z_g, z_b)`.
- `d = maxZ / max(0.2, bgSensitivity)`; foreground score `fg = clamp((d - 0.35)/0.65)`.
- Learning rate `α = bgLearningRate * (maxZ > 0.4 ? 0.12 : 1)` — foreground pixels update background 8× slower, preventing ghosts.
- `bgShadowHandling`: when luminance ratio `lc/lm ∈ (0.5, 0.95)`, `fg *= 0.15` to suppress shadows.
- `bgNoiseRemoval` removes isolated foreground specks; variance updates track gradual illumination change.

Mask input is `bgTarget` in background mode, else `diffTarget`.

## Mask modes (`mask` shader)
`binary` (step at `maskThreshold`), `grayscale` (amplified difference), `inverted` (1 − binary), `soft` (smoothstep transition). `maskSmoothing` controls blur radius.

## Temporal accumulation (`temporal` shader)
`uDecay` (`temporalDecay`) fades previous accumulator; `uTrails` (`max(trailsAmount, effects.trails)`), `uFeedback` (`max(feedbackAmount, effects.temporalFeedback)`) and `uBlend` (`temporalBlend`) combine current motion with history. Ping-pong targets `temporalA`/`temporalB` avoid read-write hazards.

## Processing modes
`difference` (frame-to-frame), `background` (adaptive model), `flow` (dense optical flow visualization), `passthrough` (raw input). All modes share the same downstream compositor/effects/color stages.
