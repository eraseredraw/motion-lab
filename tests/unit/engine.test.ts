import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Canvas2DRenderer } from '../../src/canvas/Canvas2DRenderer';
import { BUILTIN_PRESETS, cloneSettings, DEFAULT_SETTINGS, defaultLayers } from '../../src/core/defaults';
import { Engine } from '../../src/engine/Engine';
import { RECIPES } from '../../src/extract/recipes';
import { FakeCanvas, FakeVideo, installDom, uninstallDom } from './helpers/dom';

function meanBrightness(pixels: Uint8ClampedArray, x0 = 0, x1 = 240): number {
  let sum = 0, n = 0;
  for (let y = 0; y < 180; y++) {
    for (let x = x0; x < x1; x++) {
      const p = (y * 240 + x) * 4;
      sum += (pixels[p] + pixels[p + 1] + pixels[p + 2]) / 3;
      n++;
    }
  }
  return sum / n;
}

describe('Canvas2D fallback pipeline', () => {
  beforeEach(installDom);
  afterEach(uninstallDom);

  it('produces dark output on identical frames and bright output on motion', () => {
    const canvas = new FakeCanvas();
    canvas.width = 240;
    canvas.height = 180;
    const renderer = new Canvas2DRenderer(canvas as unknown as HTMLCanvasElement);
    const source = new FakeVideo();
    source.width = 640;
    source.height = 480;
    source.videoWidth = 640;
    source.videoHeight = 480;
    source.pixels.fill(40);
    const settings = cloneSettings(DEFAULT_SETTINGS);
    settings.processingMode = 'difference';
    settings.maskMode = 'binary';
    settings.diffThreshold = 0.05;
    settings.contrast = 1.3;
    const layers = defaultLayers();
    renderer.render(source as unknown as HTMLCanvasElement, settings, layers);
    const ctx = canvas.getContext('2d');
    expect(ctx).toBeTruthy();
    expect(meanBrightness(ctx!.pixels)).toBeLessThan(20);

    // Move bright object into left half
    for (let y = 0; y < 480; y++) {
      for (let x = 0; x < 320; x++) {
        const p = (y * 640 + x) * 4;
        source.pixels[p] = 240; source.pixels[p + 1] = 240; source.pixels[p + 2] = 240;
      }
    }
    renderer.render(source as unknown as HTMLCanvasElement, settings, layers);
    const left = meanBrightness(ctx!.pixels, 0, 120);
    const right = meanBrightness(ctx!.pixels, 120, 240);
    expect(left).toBeGreaterThan(80);
    expect(right).toBeLessThan(20);
    renderer.dispose();
  });

  it('responds to mirror, invert and glow controls', () => {
    const renderWith = (patch: Partial<typeof DEFAULT_SETTINGS>) => {
      const canvas = new FakeCanvas();
      canvas.width = 240; canvas.height = 180;
      const renderer = new Canvas2DRenderer(canvas as unknown as HTMLCanvasElement);
      const source = new FakeVideo();
      source.width = 640; source.height = 480; source.videoWidth = 640; source.videoHeight = 480;
      source.pixels.fill(40);
      const settings: typeof DEFAULT_SETTINGS = { ...cloneSettings(DEFAULT_SETTINGS), ...patch };
      for (let i = 0; i < 2; i++) {
        if (i === 1) {
          for (let y = 0; y < 480; y++) {
            for (let x = 0; x < 200; x++) {
              const p = (y * 640 + x) * 4;
              source.pixels[p] = 250; source.pixels[p + 1] = 250; source.pixels[p + 2] = 250;
            }
          }
        }
        renderer.render(source as unknown as HTMLCanvasElement, settings, defaultLayers());
      }
      const pixels = canvas.getContext('2d')!.pixels;
      renderer.dispose();
      return { left: meanBrightness(pixels, 0, 120), right: meanBrightness(pixels, 120, 240) };
    };
    const normal = renderWith({});
    expect(normal.left).toBeGreaterThan(normal.right);
    const mirrored = renderWith({ mirror: true });
    expect(mirrored.right).toBeGreaterThan(mirrored.left);
    const inverted = renderWith({ invert: 1 });
    expect(inverted.right).toBeGreaterThan(inverted.left);
    const glow = renderWith({ effects: { ...DEFAULT_SETTINGS.effects, glow: 1 } });
    expect(glow.left).toBeGreaterThan(normal.left);
  });
});

describe('Layer delay stack', () => {
  beforeEach(installDom);
  afterEach(uninstallDom);

  function makeSource() {
    const source = new FakeVideo();
    source.width = 640; source.height = 480; source.videoWidth = 640; source.videoHeight = 480;
    source.pixels.fill(40);
    return source;
  }

  function brightLeft(source: FakeVideo) {
    for (let y = 0; y < 480; y++) {
      for (let x = 0; x < 320; x++) {
        const p = (y * 640 + x) * 4;
        source.pixels[p] = 240; source.pixels[p + 1] = 240; source.pixels[p + 2] = 240;
      }
    }
  }

  function run(delay: number, frameDelay = 0): { left: number; right: number } {
    const canvas = new FakeCanvas();
    canvas.width = 240; canvas.height = 180;
    const renderer = new Canvas2DRenderer(canvas as unknown as HTMLCanvasElement);
    const source = makeSource();
    const settings: typeof DEFAULT_SETTINGS = {
      ...cloneSettings(DEFAULT_SETTINGS),
      maskMode: 'binary', diffThreshold: 0.05, contrast: 1.3, frameDelay,
    };
    const layer = { ...defaultLayers()[1], delay, opacity: 1, blendMode: 'normal' as const };
    for (let i = 0; i < 3; i++) {
      if (i === 2) brightLeft(source);
      renderer.render(source as unknown as HTMLCanvasElement, settings, [layer]);
    }
    const pixels = canvas.getContext('2d')!.pixels;
    renderer.dispose();
    return { left: meanBrightness(pixels, 0, 120), right: meanBrightness(pixels, 120, 240) };
  }

  it('delays difference layers by the requested number of frames', () => {
    const live = run(0);
    const delayed = run(1);
    expect(live.left).toBeGreaterThan(80);
    expect(live.right).toBeLessThan(20);
    expect(delayed.left).toBeLessThan(20);
    expect(delayed.right).toBeLessThan(20);
  });

  it('applies global frame delay to the whole pipeline', () => {
    const shifted = run(0, 1);
    expect(shifted.left).toBeLessThan(20);
    expect(shifted.right).toBeLessThan(20);
  });
});

describe('Engine integration (forceCanvas2D)', () => {
  beforeEach(installDom);
  afterEach(uninstallDom);

  it('runs full lifecycle: settings, layers, presets, snapshot, regions, dispose', async () => {
    const canvas = new FakeCanvas();
    const overlay = new FakeCanvas();
    const engine = new Engine({ canvas: canvas as unknown as HTMLCanvasElement, overlayCanvas: overlay as unknown as HTMLCanvasElement, forceCanvas2D: true, autoStartDemo: false });
    expect(engine.getBackend()).toBe('canvas2d');
    const events: string[] = [];
    engine.bus.on('settings', () => events.push('settings'));
    engine.bus.on('layers', () => events.push('layers'));
    engine.bus.on('source', () => events.push('source'));

    const caps = await engine.setSource('demo');
    expect(caps?.kind).toBe('demo');
    expect(engine.getSourceKind()).toBe('demo');
    engine.setViewport(400, 600);
    engine.setSettings({ regionsEnabled: true, processingMode: 'difference', maskMode: 'binary' });
    expect(engine.getSettings().regionsEnabled).toBe(true);
    expect(engine.getSettings().processingMode).toBe('difference');
    engine.setLayers([{ ...defaultLayers()[0], opacity: 0.5 }]);
    expect(engine.getLayers()[0].opacity).toBe(0.5);
    engine.loadPreset(BUILTIN_PRESETS[4]);
    expect(engine.getActivePresetId()).toBe(BUILTIN_PRESETS[4].id);
    engine.resetBackground();
    engine.resetSettings();
    expect(engine.getSettings()).toEqual(DEFAULT_SETTINGS);
    expect(engine.getLayers().map((l) => l.delay)).toEqual(defaultLayers().map((l) => l.delay));
    const snap = await engine.snapshot({ format: 'png', quality: 0.94 });
    expect(snap.filename).toMatch(/\.png$/);
    expect(snap.blob.size).toBeGreaterThan(0);
    expect(events).toContain('settings');
    expect(events).toContain('layers');
    expect(events).toContain('source');
    engine.stopSource();
    expect(engine.getSourceKind()).toBeNull();
    engine.dispose();
    expect(engine.loseContextForTest()).toBe(false);
  });

  it('reports camera source error without crashing', async () => {
    const engine = new Engine({ canvas: new FakeCanvas() as unknown as HTMLCanvasElement, forceCanvas2D: true, autoStartDemo: false });
    const errors: string[] = [];
    engine.bus.on('error', (e) => errors.push(e.code));
    const caps = await engine.setSource('camera');
    expect(caps).toBeNull();
    expect(errors).toContain('SecurityError');
    engine.dispose();
  });
});

describe('Motion Extract recipes', () => {
  it('provides 5 distinct recipes with valid settings patches', () => {
    expect(RECIPES).toHaveLength(5);
    expect(new Set(RECIPES.map((r) => r.id)).size).toBe(5);
    for (const r of RECIPES) {
      const merged = { ...cloneSettings(DEFAULT_SETTINGS), ...r.patch, effects: { ...DEFAULT_SETTINGS.effects, ...(r.patch.effects ?? {}) } };
      expect(Object.keys(merged.effects)).toEqual(Object.keys(DEFAULT_SETTINGS.effects));
      expect(['difference', 'background', 'flow']).toContain(merged.processingMode);
      for (const v of Object.values(merged.effects)) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      expect(r.layers?.length).toBeGreaterThanOrEqual(3);
      for (const l of r.layers ?? []) {
        expect(l.delay).toBeGreaterThanOrEqual(0);
        expect(l.delay).toBeLessThan(merged.historyDepth);
      }
    }
    expect(RECIPES.find((r) => r.id === 'flow')?.patch.processingMode).toBe('flow');
    expect(RECIPES.find((r) => r.id === 'mask')?.patch.maskMode).toBe('binary');
  });
});
