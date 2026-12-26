# Dense Optical Flow (GPU)

## Model
Horn–Schunck global smoothness formulation on grayscale intensity `I`:
- Brightness constancy: `I_x u + I_y v + I_t ≈ 0`.
- Smoothness term weighted by `flowAlpha` (regularization).
- Iterative Jacobi relaxation per pixel:
  `u = ū − I_x (I_x ū + I_y v̄ + I_t) / (α² + I_x² + I_y²)`,
  `v = v̄ − I_y (I_x ū + I_y v̄ + I_t) / (α² + I_x² + I_y²)`,
  where `ū, v̄` are 4-neighbor averages of the previous iteration.

## Implementation (`WebGLRenderer.render` stage 6)
1. Previous and current frames are downsampled into `flowPrev` / `flowCur` (low-res targets, `flowScale` controls size).
2. `flowGradient` computes `I_x`, `I_y`, `I_t` into `flowGrad` (RG = spatial, B = temporal).
3. `flowA` cleared to neutral `(0.5, 0.5, 0, 1)` — encoding `(u, v)` in `[0,1]` with 0.5 as zero motion.
4. `flowSolve` runs `flowIterations` (2–24) ping-pong passes between `flowA` and `flowB` using `uGrad`, `uFlow`, `uTexel`, `uAlpha`.
5. Latest iteration becomes `flowTexture`, used by stage 8 (`flow` layer source), stage 9 (`rgbMotion`), and stage 10 (`flowDisplay`).

## Execution gating
Flow is computed only when `processingMode === 'flow'`, `flowDisplay !== 'off'`, or any of `rgbMotion`, `temporalFeedback`, `echo` > 0.01. Otherwise `neutralFlowTex` is bound — no solve cost.

## Visualization (`color` shader)
`flowDisplay` values:
- `off` — no overlay.
- `color` — direction-coded hue, magnitude-coded brightness, scaled by `flowGain`.
- `magnitude` — grayscale speed map.
- `vectors` — line-like directional glyphs.

## CPU fallback
`Canvas2DRenderer` approximates flow with a local spatial gradient (`dx` between `(x,y)` and `(x+4,y+4)`), supporting `magnitude` and `color` displays; full iterative Jacobi solve is GPU-only.
