import { describe, expect, it } from 'vitest';
import { downsampleToGray, extractRegions, RegionTracker } from '../../src/motion/regions';

describe('motion regions', () => {
  it('extracts 8-connected components with area, centroid and intensity', () => {
    const w = 16, h = 16;
    const mask = new Float32Array(w * h);
    for (let y = 2; y <= 5; y++) for (let x = 2; x <= 5; x++) mask[y * w + x] = 1;
    for (let y = 10; y <= 11; y++) for (let x = 10; x <= 11; x++) mask[y * w + x] = 0.8;
    const regions = extractRegions(mask, w, h, { threshold: 0.5, minArea: 2 });
    expect(regions).toHaveLength(2);
    expect(regions[0].area).toBe(16);
    expect(regions[0].cx).toBeCloseTo(3.5 / 16, 2);
    expect(regions[0].cy).toBeCloseTo(3.5 / 16, 2);
    expect(regions[0].intensity).toBeCloseTo(1, 3);
    expect(regions[1].area).toBe(4);
    expect(extractRegions(mask, w, h, { threshold: 0.5, minArea: 5 })).toHaveLength(1);
    expect(extractRegions(mask, 0, 0, { threshold: 0.5, minArea: 1 })).toEqual([]);
  });

  it('tracks stable IDs and estimates velocity', () => {
    const tracker = new RegionTracker();
    const r1 = { id: 0, x: 0.1, y: 0.1, w: 0.1, h: 0.1, cx: 0.15, cy: 0.15, area: 10, intensity: 1, age: 0, vx: 0, vy: 0 };
    const first = tracker.update([r1], 0.1);
    expect(first[0].age).toBe(1);
    const id = first[0].id;
    const second = tracker.update([{ ...r1, cx: 0.2, cy: 0.15 }], 0.1);
    expect(second[0].id).toBe(id);
    expect(second[0].age).toBe(2);
    expect(second[0].vx).toBeCloseTo(0.5, 2);
    tracker.reset();
    expect(tracker.update([r1], 0.1)[0].id).not.toBe(id);
  });

  it('downsamples RGBA to a grayscale grid', () => {
    const w = 4, h = 4;
    const pixels = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      pixels[i * 4] = 255;
      pixels[i * 4 + 1] = 255;
      pixels[i * 4 + 2] = 255;
      pixels[i * 4 + 3] = 255;
    }
    const gray = downsampleToGray(pixels, w, h, 2, 2, false);
    expect(gray).toHaveLength(4);
    expect(Array.from(gray)).toEqual([1, 1, 1, 1]);
    const black = new Float32Array(w * h * 4);
    expect(Array.from(downsampleToGray(black, w, h, 2, 2))).toEqual([0, 0, 0, 0]);
  });
});
