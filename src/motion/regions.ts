import type { MotionRegion } from '../core/types';

export interface RegionExtractOptions {
  threshold: number;
  minArea: number;
  maxRegions?: number;
}

/** 8-connected component labelling on a downsampled mask array. */
export function extractRegions(
  mask: ArrayLike<number>,
  width: number,
  height: number,
  options: RegionExtractOptions,
): MotionRegion[] {
  const { threshold, minArea, maxRegions = 24 } = options;
  const n = width * height;
  if (mask.length < n || n === 0) return [];
  const labels = new Int32Array(n);
  const stack = new Int32Array(n);
  const regions: MotionRegion[] = [];
  let nextId = 1;

  for (let start = 0; start < n; start++) {
    if (labels[start] !== 0 || mask[start] < threshold) continue;
    const id = nextId++;
    let sp = 0;
    stack[sp++] = start;
    labels[start] = id;
    let minX = width, maxX = -1, minY = height, maxY = -1;
    let area = 0;
    let sumX = 0, sumY = 0, sumI = 0;

    while (sp > 0) {
      const idx = stack[--sp];
      const x = idx % width;
      const y = (idx / width) | 0;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      area++;
      sumX += x; sumY += y; sumI += mask[idx];
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const ni = ny * width + nx;
          if (labels[ni] === 0 && mask[ni] >= threshold) {
            labels[ni] = id;
            stack[sp++] = ni;
          }
        }
      }
    }
    if (area >= minArea) {
      regions.push({
        id,
        x: minX / width,
        y: minY / height,
        w: (maxX - minX + 1) / width,
        h: (maxY - minY + 1) / height,
        cx: (sumX / area) / width,
        cy: (sumY / area) / height,
        area,
        intensity: sumI / area,
        age: 0,
        vx: 0,
        vy: 0,
      });
    }
  }
  regions.sort((a, b) => b.area - a.area);
  return regions.slice(0, maxRegions);
}

/** Nearest-centroid tracker with stable IDs and velocity estimation. */
export class RegionTracker {
  private tracks: MotionRegion[] = [];
  private nextId = 1;
  private maxDistance = 0.12;

  update(regions: MotionRegion[], dtSeconds: number): MotionRegion[] {
    const dt = Math.max(0.001, dtSeconds);
    const used = new Set<number>();
    const result: MotionRegion[] = [];
    for (const r of regions) {
      let best: MotionRegion | null = null;
      let bestDist = this.maxDistance;
      for (const t of this.tracks) {
        if (used.has(t.id)) continue;
        const dist = Math.hypot(r.cx - t.cx, r.cy - t.cy);
        if (dist < bestDist) { bestDist = dist; best = t; }
      }
      if (best) {
        used.add(best.id);
        best.vx = (r.cx - best.cx) / dt;
        best.vy = (r.cy - best.cy) / dt;
        best.cx = r.cx;
        best.cy = r.cy;
        best.x = r.x; best.y = r.y; best.w = r.w; best.h = r.h;
        best.area = r.area; best.intensity = r.intensity;
        best.age++;
        result.push({ ...best });
      } else {
        const fresh = { ...r, id: this.nextId++, age: 1, vx: 0, vy: 0 };
        result.push(fresh);
      }
    }
    this.tracks = result;
    return result;
  }

  reset(): void {
    this.tracks = [];
  }
}

/** Downsample an RGBA/RGB image (bottom-up or top-down) to a grayscale grid. */
export function downsampleToGray(
  pixels: ArrayLike<number>,
  srcWidth: number,
  srcHeight: number,
  gridWidth: number,
  gridHeight: number,
  bottomUp = true,
): Float32Array {
  const out = new Float32Array(gridWidth * gridHeight);
  for (let gy = 0; gy < gridHeight; gy++) {
    const sy = bottomUp
      ? srcHeight - 1 - Math.floor((gy + 0.5) / gridHeight * srcHeight)
      : Math.floor((gy + 0.5) / gridHeight * srcHeight);
    for (let gx = 0; gx < gridWidth; gx++) {
      const sx = Math.floor((gx + 0.5) / gridWidth * srcWidth);
      const p = (Math.max(0, Math.min(srcHeight - 1, sy)) * srcWidth + Math.max(0, Math.min(srcWidth - 1, sx))) * 4;
      out[gy * gridWidth + gx] = (pixels[p] * 0.299 + pixels[p + 1] * 0.587 + pixels[p + 2] * 0.114) / 255;
    }
  }
  return out;
}
