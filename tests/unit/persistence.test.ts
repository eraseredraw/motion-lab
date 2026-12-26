import { beforeEach, describe, expect, it } from 'vitest';
import { BUILTIN_PRESETS, cloneSettings, DEFAULT_SETTINGS, makeLayer } from '../../src/core/defaults';
import {
  deletePreset,
  exportPresets,
  importPresets,
  listPresets,
  loadSession,
  saveSession,
  saveUserPresets,
  upsertPreset,
} from '../../src/core/persistence';
import type { Preset } from '../../src/core/types';
import { installDom, uninstallDom } from './helpers/dom';

function customPreset(id: string, name: string): Preset {
  return {
    id,
    name,
    builtin: false,
    createdAt: 1234,
    settings: cloneSettings(DEFAULT_SETTINGS),
    layers: [makeLayer('L', 'mask')],
  };
}

describe('preset & session persistence', () => {
  beforeEach(() => {
    installDom();
    localStorage.clear();
  });

  it('lists 13 built-ins with no user presets initially', () => {
    expect(listPresets()).toHaveLength(13);
    expect(listPresets().every((p) => p.builtin)).toBe(true);
  });

  it('upserts, renames and deletes user presets without touching built-ins', () => {
    const p = customPreset('u1', 'My Look');
    expect(upsertPreset(p).find((x) => x.id === 'u1')?.name).toBe('My Look');
    expect(upsertPreset({ ...p, name: 'Renamed' }).find((x) => x.id === 'u1')?.name).toBe('Renamed');
    expect(listPresets().filter((x) => !x.builtin)).toHaveLength(1);
    deletePreset('classic-difference');
    expect(listPresets().some((x) => x.id === 'classic-difference')).toBe(true);
    expect(deletePreset('u1').some((x) => x.id === 'u1')).toBe(false);
    expect(listPresets()).toHaveLength(13);
  });

  it('exports only user presets and imports with sanitization', () => {
    upsertPreset(customPreset('u1', 'One'));
    upsertPreset(customPreset('u2', 'Two'));
    const json = exportPresets(listPresets());
    const parsed = JSON.parse(json);
    expect(parsed.format).toBe('motionlab-presets');
    expect(parsed.version).toBe(2);
    expect(parsed.presets).toHaveLength(2);
    localStorage.clear();
    const res = importPresets(json);
    expect(res.error).toBeUndefined();
    expect(res.imported).toHaveLength(2);
    expect(res.all.filter((p) => !p.builtin)).toHaveLength(2);
    expect(importPresets('{bad json').error).toBeTruthy();
    expect(importPresets('{"presets": "nope"}').error).toBe('Invalid preset file format');
  });

  it('survives corrupt localStorage data', () => {
    localStorage.setItem('motionlab.presets.v2', '{{{');
    localStorage.setItem('motionlab.session.v2', 'not json');
    expect(listPresets()).toHaveLength(13);
    expect(loadSession()).toBeNull();
  });

  it('saves and restores session state', () => {
    const p = BUILTIN_PRESETS[3];
    saveSession({ settings: p.settings, layers: p.layers, activePresetId: p.id });
    const restored = loadSession();
    expect(restored?.activePresetId).toBe(p.id);
    expect(restored?.settings.maskMode).toBe('binary');
    expect(restored?.layers[0].source).toBe('mask');
  });

  it('returns false when storage is unavailable', () => {
    uninstallDom();
    expect(saveUserPresets([])).toBe(false);
    expect(loadSession()).toBeNull();
    expect(listPresets()).toHaveLength(13);
    installDom();
  });
});
