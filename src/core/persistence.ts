import { BUILTIN_PRESETS, cloneLayers, cloneSettings, sanitizeLayers, sanitizeSettings } from './defaults';
import type { EngineSettings, Layer, Preset } from './types';

const PRESETS_KEY = 'motionlab.presets.v2';
const SESSION_KEY = 'motionlab.session.v2';

export interface SessionState {
  settings: EngineSettings;
  layers: Layer[];
  activePresetId: string;
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function listPresets(): Preset[] {
  const store = storage();
  let user: Preset[] = [];
  if (store) {
    try {
      const parsed = JSON.parse(store.getItem(PRESETS_KEY) ?? '[]');
      if (Array.isArray(parsed)) {
        user = parsed
          .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object')
          .map((p, i) => ({
            id: typeof p.id === 'string' ? p.id : `user-${i}`,
            name: typeof p.name === 'string' ? p.name.slice(0, 60) : `Preset ${i + 1}`,
            builtin: false,
            createdAt: typeof p.createdAt === 'number' ? p.createdAt : Date.now(),
            settings: sanitizeSettings(p.settings),
            layers: sanitizeLayers(p.layers),
          }));
      }
    } catch {
      user = [];
    }
  }
  return [...BUILTIN_PRESETS, ...user];
}

export function saveUserPresets(presets: Preset[]): boolean {
  const store = storage();
  if (!store) return false;
  const user = presets.filter((p) => !p.builtin).map((p) => ({
    id: p.id,
    name: p.name,
    createdAt: p.createdAt,
    settings: p.settings,
    layers: p.layers,
  }));
  try {
    store.setItem(PRESETS_KEY, JSON.stringify(user));
    return true;
  } catch {
    return false;
  }
}

export function upsertPreset(preset: Preset): Preset[] {
  const all = listPresets();
  const idx = all.findIndex((p) => p.id === preset.id);
  const id = idx >= 0 && all[idx].builtin ? `user-${preset.id}-${Date.now().toString(36)}` : preset.id;
  const safe: Preset = {
    ...preset,
    id,
    builtin: false,
    settings: cloneSettings(sanitizeSettings(preset.settings)),
    layers: cloneLayers(sanitizeLayers(preset.layers)),
  };
  if (idx >= 0 && !all[idx].builtin) all[idx] = safe;
  else all.push(safe);
  saveUserPresets(all);
  return all;
}

export function deletePreset(id: string): Preset[] {
  const all = listPresets().filter((p) => p.builtin || p.id !== id);
  saveUserPresets(all);
  return all;
}

export function exportPresets(presets: Preset[]): string {
  return JSON.stringify({
    format: 'motionlab-presets',
    version: 2,
    exportedAt: new Date().toISOString(),
    presets: presets.filter((p) => !p.builtin),
  }, null, 2);
}

export function importPresets(json: string): { imported: Preset[]; all: Preset[]; error?: string } {
  try {
    const parsed = JSON.parse(json);
    const list = Array.isArray(parsed) ? parsed : parsed?.presets;
    if (!Array.isArray(list)) return { imported: [], all: listPresets(), error: 'Invalid preset file format' };
    const imported: Preset[] = list.slice(0, 100).map((p: Record<string, unknown>, i: number) => ({
      id: `import-${Date.now().toString(36)}-${i}`,
      name: typeof p?.name === 'string' ? p.name.slice(0, 60) : `Imported ${i + 1}`,
      builtin: false,
      createdAt: Date.now(),
      settings: sanitizeSettings(p?.settings),
      layers: sanitizeLayers(p?.layers),
    }));
    const all = listPresets();
    saveUserPresets([...all, ...imported]);
    return { imported, all: listPresets() };
  } catch (err) {
    return { imported: [], all: listPresets(), error: err instanceof Error ? err.message : 'Parse error' };
  }
}

export function loadSession(): SessionState | null {
  const store = storage();
  if (!store) return null;
  try {
    const parsed = JSON.parse(store.getItem(SESSION_KEY) ?? 'null');
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      settings: sanitizeSettings(parsed.settings),
      layers: sanitizeLayers(parsed.layers),
      activePresetId: typeof parsed.activePresetId === 'string' ? parsed.activePresetId : 'classic-difference',
    };
  } catch {
    return null;
  }
}

export function saveSession(state: SessionState): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(SESSION_KEY, JSON.stringify(state));
  } catch {
    // quota or private mode: ignore
  }
}
