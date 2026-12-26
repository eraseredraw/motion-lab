import { useRef, useState } from 'react';
import { deletePreset, exportPresets, importPresets, listPresets, upsertPreset } from '../core/persistence';
import type { Preset } from '../core/types';
import type { EngineApi } from '../hooks/useEngine';
import { Button, Section } from '../components/Controls';

export function PresetsPanel({ api }: { api: EngineApi }) {
  const [presets, setPresets] = useState<Preset[]>(() => listPresets());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const importRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = () => { setPresets(listPresets()); };
  const selected = presets.find((p) => p.id === selectedId) ?? null;
  const activeId = api.engine?.getActivePresetId();

  const saveCurrent = () => {
    const name = newName.trim() || `Custom ${presets.filter((p) => !p.builtin).length + 1}`;
    const preset: Preset = {
      id: `user-${Date.now().toString(36)}`,
      name,
      builtin: false,
      createdAt: Date.now(),
      settings: api.engine?.getSettings() ?? api.settings,
      layers: api.engine?.getLayers() ?? api.layers,
    };
    setPresets(upsertPreset(preset));
    api.loadPreset(preset);
    setNewName('');
    setMessage(`Saved "${name}"`);
  };

  const duplicate = (p: Preset) => {
    const copy: Preset = {
      ...p,
      id: `user-${Date.now().toString(36)}`,
      name: `${p.name} Copy`,
      builtin: false,
      createdAt: Date.now(),
      settings: { ...p.settings, effects: { ...p.settings.effects } },
      layers: p.layers.map((l) => ({ ...l, transform: { ...l.transform }, effects: { ...l.effects } })),
    };
    setPresets(upsertPreset(copy));
    setSelectedId(copy.id);
  };

  const rename = (p: Preset) => {
    const name = window.prompt('Rename preset', p.name);
    if (!name?.trim()) return;
    setPresets(upsertPreset({ ...p, name: name.trim().slice(0, 60) }));
  };

  const remove = (p: Preset) => {
    setPresets(deletePreset(p.id));
    if (selectedId === p.id) setSelectedId(null);
  };

  const doExport = () => {
    const json = exportPresets(presets);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'motionlab-presets.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage('Exported user presets');
  };

  const doImport = async (file?: File) => {
    if (!file) return;
    const res = importPresets(await file.text());
    setPresets(res.all);
    setMessage(res.error ? `Import failed: ${res.error}` : `Imported ${res.imported.length} preset(s)`);
  };

  return (
    <div className="stack">
      {message && <div className="notice notice-info">{message}</div>}

      <Section title="Save Current State" subtitle="Whole engine + layer configuration">
        <input
          type="text"
          className="text-input"
          placeholder="Preset name"
          value={newName}
          maxLength={60}
          onChange={(e) => setNewName(e.target.value)}
        />
        <div className="btn-row">
          <Button onClick={saveCurrent} variant="accent">Save Preset</Button>
          <Button onClick={() => { api.resetSettings(); setMessage('Settings reset to defaults'); }}>Reset Defaults</Button>
        </div>
      </Section>

      <Section title="Built-in Presets" subtitle={`${presets.filter((p) => p.builtin).length} configurations`}>
        <div className="preset-list">
          {presets.filter((p) => p.builtin).map((p) => (
            <div key={p.id} className={`preset-item ${activeId === p.id ? 'active' : ''}`}>
              <button type="button" className="preset-main" onClick={() => { api.loadPreset(p); setSelectedId(p.id); }}>
                <span>{p.name}</span>
                <span className="preset-tag">{p.settings.processingMode}</span>
              </button>
              <button type="button" className="mini" onClick={() => duplicate(p)} title="Duplicate">⧉</button>
            </div>
          ))}
        </div>
      </Section>

      <Section title="My Presets" subtitle={`${presets.filter((p) => !p.builtin).length} saved locally`}>
        {presets.filter((p) => !p.builtin).length === 0 ? (
          <p className="muted">No custom presets yet. Save your current configuration above.</p>
        ) : (
          <div className="preset-list">
            {presets.filter((p) => !p.builtin).map((p) => (
              <div key={p.id} className={`preset-item ${activeId === p.id ? 'active' : ''}`}>
                <button type="button" className="preset-main" onClick={() => { api.loadPreset(p); setSelectedId(p.id); }}>
                  <span>{p.name}</span>
                  <span className="preset-tag">{p.settings.processingMode}</span>
                </button>
                <button type="button" className="mini" onClick={() => rename(p)} title="Rename">✎</button>
                <button type="button" className="mini" onClick={() => duplicate(p)} title="Duplicate">⧉</button>
                <button type="button" className="mini danger" onClick={() => remove(p)} title="Delete">✕</button>
              </div>
            ))}
          </div>
        )}
        {selected && !selected.builtin && (
          <div className="muted small">Selected: {selected.name} · {new Date(selected.createdAt).toLocaleString()}</div>
        )}
        <div className="btn-row">
          <Button onClick={doExport}>Export JSON</Button>
          <Button onClick={() => importRef.current?.click()}>Import JSON</Button>
          <Button onClick={refresh}>Refresh</Button>
        </div>
        <input ref={importRef} type="file" accept="application/json,.json" className="hidden-input"
          onChange={(e) => { void doImport(e.target.files?.[0]); e.target.value = ''; }} />
      </Section>
    </div>
  );
}
