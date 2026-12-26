import { describe, expect, it } from 'vitest';
import {
  BUILTIN_PRESETS,
  clamp,
  cloneLayers,
  cloneSettings,
  DEFAULT_SETTINGS,
  defaultLayers,
  EFFECT_IDS,
  makeLayer,
  sanitizeLayers,
  sanitizeSettings,
} from '../../src/core/defaults';
import { EventBus } from '../../src/core/eventBus';

describe('defaults & sanitization', () => {
  it('ships 13 built-in presets with full settings and layers', () => {
    expect(BUILTIN_PRESETS).toHaveLength(13);
    for (const p of BUILTIN_PRESETS) {
      expect(p.builtin).toBe(true);
      expect(p.id).toBeTruthy();
      expect(p.name).toBeTruthy();
      expect(p.layers.length).toBeGreaterThan(0);
      expect(Object.keys(p.settings.effects).sort()).toEqual([...EFFECT_IDS].sort());
      for (const id of EFFECT_IDS) {
        expect(p.settings.effects[id]).toBeGreaterThanOrEqual(0);
        expect(p.settings.effects[id]).toBeLessThanOrEqual(1);
      }
    }
    const ids = new Set(BUILTIN_PRESETS.map((p) => p.id));
    expect(ids.size).toBe(13);
  });

  it('clamps and deep-clones settings and layers', () => {
    expect(clamp(-5, 0, 1)).toBe(0);
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(0.4, 0, 1)).toBe(0.4);
    const s = cloneSettings(DEFAULT_SETTINGS);
    s.effects.glow = 0.7;
    s.curveRed[2] = 0.9;
    expect(DEFAULT_SETTINGS.effects.glow).not.toBe(0.7);
    expect(DEFAULT_SETTINGS.curveRed[2]).not.toBe(0.9);
    const layers = defaultLayers();
    layers[0].name = 'changed';
    layers[0].transform.scale = 0.1;
    expect(defaultLayers()[0].name).not.toBe('changed');
    expect(cloneLayers(layers)[0].transform).not.toBe(layers[0].transform);
  });

  it('sanitizes invalid, partial or malicious persisted settings', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings('bad')).toEqual(DEFAULT_SETTINGS);
    const s = sanitizeSettings({
      diffSensitivity: 999,
      processingMode: 'nope',
      maskMode: 'binary',
      flowDisplay: 'vectors',
      powerMode: 'low',
      mirror: true,
      curveRed: [0, 0.2, 0.5, 0.8, 1],
      channelMix: Array(9).fill(0.5),
      effects: { glow: 5, unknownFx: 1 },
      regionsEnabled: true,
    });
    expect(s.diffSensitivity).toBe(999); // numeric keys preserve finite values
    expect(s.processingMode).toBe('difference');
    expect(s.maskMode).toBe('binary');
    expect(s.flowDisplay).toBe('vectors');
    expect(s.powerMode).toBe('low');
    expect(s.mirror).toBe(true);
    expect(s.effects.glow).toBe(1);
    expect(s.effects).not.toHaveProperty('unknownFx');
    expect(s.curveRed).toEqual([0, 0.2, 0.5, 0.8, 1]);
    expect(s.channelMix).toHaveLength(9);
    expect(sanitizeSettings({ diffSensitivity: Number.NaN }).diffSensitivity).toBe(DEFAULT_SETTINGS.diffSensitivity);
  });

  it('sanitizes layers with valid sources/blend modes and caps count', () => {
    expect(sanitizeLayers(null)).toEqual(defaultLayers());
    expect(sanitizeLayers([])).toEqual(defaultLayers());
    const layers = sanitizeLayers([
      { name: 'A', source: 'mask', blendMode: 'screen', opacity: 2, delay: 100, transform: { scale: 3 } },
      { name: 'Bad', source: 'invalid', blendMode: 'invalid' },
      ...Array.from({ length: 20 }, () => ({ name: 'x' })),
    ]);
    expect(layers.length).toBeLessThanOrEqual(12);
    expect(layers[0].source).toBe('mask');
    expect(layers[0].blendMode).toBe('screen');
    expect(layers[0].opacity).toBe(2);
    expect(layers[0].delay).toBe(8);
    expect(layers[0].transform.scale).toBe(3);
    expect(layers[1].source).toBe(makeLayer('x').source);
  });
});

describe('EventBus', () => {
  it('delivers typed events and supports unsubscribe and clear', () => {
    const bus = new EventBus();
    const seen: number[] = [];
    const off = bus.on('metrics', (m) => seen.push(m.fps));
    bus.emit('metrics', { fps: 60 } as never);
    off();
    bus.emit('metrics', { fps: 30 } as never);
    expect(seen).toEqual([60]);
  });

  it('isolates handler exceptions', () => {
    const bus = new EventBus();
    const seen: string[] = [];
    bus.on('error', () => { throw new Error('boom'); });
    bus.on('error', (e) => seen.push(e.code));
    expect(() => bus.emit('error', { code: 'X', message: 'm' })).not.toThrow();
    expect(seen).toEqual(['X']);
    bus.clear();
  });
});
