# Region Tracking & Motion Effects (Reference)

## Region extraction (`src/motion/regions.ts`)
1. `downsampleToGray(pixels, srcW, srcH, gw, gh, flipY)` converts RGBA byte buffer to a `gw × gh` (64×48) Float32 grayscale grid; GPU `readPixels` output is bottom-up so `flipY = true`, Canvas2D `getImageData` is top-down so `flipY = false`.
2. `extractRegions(gray, gw, gh, { threshold, minArea })` runs 4-connected component labeling (BFS over above-threshold cells), computes bounding box `(x, y, w, h)`, centroid `(cx, cy)`, area and mean intensity; filters components below `minArea` and assigns stable IDs sorted by area/position.
3. `RegionTracker.update(raw, dt)` matches each new region to previous regions by nearest centroid within a distance threshold, carries over ID and `age`, computes velocity `(vx, vy)`, then decays unmatched regions and drops stale ones.

## Overlay
`Engine.drawRegionOverlay` renders on `overlayCanvas` (separate DOM layer above the output canvas): cyan translucent rect, stroke, centroid dot, and `#id area` label. Only active when `settings.regionsEnabled`; overlay is not part of snapshots or recordings.

## Effect parameter reference
- `glowRadius`, `glowIntensity` — separable blur radius and glow gain (stage 7/9).
- `outlineThickness` — edge width in texels for `outline` effect.
- `particleDensity` — number of procedural particles per unit area for `particles`.
- `historyDepth` (2–8), `temporalDecay`, `trailsAmount`, `feedbackAmount`, `temporalBlend` — temporal buffers.
- `frameDelay`, `channelDelay`, `channelSeparation`, `channelOffsetX/Y`, `rgbGhosting` — `frameDelay` shifts the shared input history before all processor stages, the rest are color/time shifts in final color pass.

## CPU effect approximation
`Canvas2DRenderer` applies glow, trails, echo, ghosting, motionBlur, neonMotion, outline, silhouette, color LUTs, channel separation, invert, exposure/levels/gamma/contrast/saturation/hue and magnitude/color flow display. `particles` and `vectors` display are GPU-only.
