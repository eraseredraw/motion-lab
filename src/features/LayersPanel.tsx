import { useState } from 'react';
import { BLEND_MODES, EFFECT_LABELS, makeLayer } from '../core/defaults';
import type { BlendMode, EffectId, Layer, LayerSource } from '../core/types';
import type { EngineApi } from '../hooks/useEngine';
import { Button, Section, Segmented, Slider, Toggle } from '../components/Controls';

const LAYER_SOURCES: Array<{ value: LayerSource; label: string }> = [
  { value: 'raw', label: 'Original' },
  { value: 'difference', label: 'Difference' },
  { value: 'mask', label: 'Motion Mask' },
  { value: 'background', label: 'BG Sub' },
  { value: 'temporal', label: 'Temporal' },
  { value: 'flow', label: 'Flow' },
];

const SOURCE_LABELS: Record<LayerSource, string> = Object.fromEntries(
  LAYER_SOURCES.map((o) => [o.value, o.label]),
) as Record<LayerSource, string>;

export function LayersPanel({ api }: { api: EngineApi }) {
  const layers = api.layers;
  const [selectedId, setSelectedId] = useState<string | null>(layers[0]?.id ?? null);
  const selected = layers.find((l) => l.id === selectedId) ?? layers[0] ?? null;

  const commit = (next: Layer[]) => {
    api.updateLayers(next);
    if (selected && !next.some((l) => l.id === selected.id)) setSelectedId(next[0]?.id ?? null);
  };

  const patchLayer = (id: string, patch: Partial<Layer>) =>
    commit(layers.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  const patchTransform = (id: string, patch: Partial<Layer['transform']>) =>
    commit(layers.map((l) => (l.id === id ? { ...l, transform: { ...l.transform, ...patch } } : l)));

  const patchEffect = (id: string, fx: EffectId, value: number) =>
    commit(layers.map((l) => (l.id === id ? { ...l, effects: { ...l.effects, [fx]: value } } : l)));

  const maxDelay = Math.max(1, (api.settings?.historyDepth ?? 8) - 1);

  const add = () => {
    const layer = makeLayer(`Layer ${layers.length + 1}`, 'difference');
    layer.blendMode = 'screen';
    layer.opacity = 0.7;
    layer.delay = ((layers.length - 1) % maxDelay) + 1;
    commit([...layers, layer]);
    setSelectedId(layer.id);
  };

  const duplicate = (layer: Layer) => {
    const copy: Layer = {
      ...layer,
      id: makeLayer(layer.name).id,
      name: `${layer.name} Copy`,
      transform: { ...layer.transform },
      effects: { ...layer.effects },
    };
    const idx = layers.findIndex((l) => l.id === layer.id);
    const next = [...layers];
    next.splice(idx + 1, 0, copy);
    commit(next);
    setSelectedId(copy.id);
  };

  const move = (id: string, dir: -1 | 1) => {
    const idx = layers.findIndex((l) => l.id === id);
    const to = idx + dir;
    if (idx < 0 || to < 0 || to >= layers.length) return;
    const next = [...layers];
    [next[idx], next[to]] = [next[to], next[idx]];
    commit(next);
  };

  return (
    <div className="stack">
      <Section title="Layer Stack" subtitle={`${layers.length} layer${layers.length === 1 ? '' : 's'} · top renders last · delay in frames`} badge="COMPOSITOR">
        <div className="layer-list">
          {layers.map((layer, i) => (
            <div
              key={layer.id}
              className={`layer-item ${selected?.id === layer.id ? 'selected' : ''} ${!layer.enabled ? 'disabled' : ''}`}
              onClick={() => setSelectedId(layer.id)}
            >
              <button
                type="button"
                className={`eye ${layer.enabled ? 'on' : ''}`}
                onClick={(e) => { e.stopPropagation(); patchLayer(layer.id, { enabled: !layer.enabled }); }}
                title="Toggle layer"
              >
                {layer.enabled ? '◉' : '○'}
              </button>
              <div className="layer-meta">
                <span className="layer-name">{layer.name}</span>
                <span className="layer-sub">{SOURCE_LABELS[layer.source]} · {layer.blendMode} · {Math.round(layer.opacity * 100)}%</span>
              </div>
              <div className="layer-delay" title="Temporal delay between layers (frames)">
                <button type="button" onClick={(e) => { e.stopPropagation(); patchLayer(layer.id, { delay: Math.max(0, layer.delay - 1) }); }} disabled={layer.delay <= 0}>−</button>
                <span>D{layer.delay}</span>
                <button type="button" onClick={(e) => { e.stopPropagation(); patchLayer(layer.id, { delay: Math.min(maxDelay, layer.delay + 1) }); }} disabled={layer.delay >= maxDelay}>+</button>
              </div>
              <div className="layer-actions">
                <button type="button" onClick={(e) => { e.stopPropagation(); move(layer.id, -1); }} disabled={i === 0} title="Move up">↑</button>
                <button type="button" onClick={(e) => { e.stopPropagation(); move(layer.id, 1); }} disabled={i === layers.length - 1} title="Move down">↓</button>
                <button type="button" onClick={(e) => { e.stopPropagation(); duplicate(layer); }} title="Duplicate">⧉</button>
                <button type="button" onClick={(e) => { e.stopPropagation(); commit(layers.filter((l) => l.id !== layer.id)); }} title="Delete">✕</button>
              </div>
            </div>
          ))}
        </div>
        <Button onClick={add} variant="accent">+ Add Layer</Button>
      </Section>

      {selected && (
        <Section title={`Edit · ${selected.name}`} subtitle="Independent layer parameters">
          <label className="ctrl-text">
            <span className="ctrl-label">Name</span>
            <input type="text" value={selected.name} maxLength={40}
              onChange={(e) => patchLayer(selected.id, { name: e.target.value })} />
          </label>
          <Segmented<LayerSource>
            label="Source"
            value={selected.source}
            options={LAYER_SOURCES}
            onChange={(source) => patchLayer(selected.id, { source })}
          />
          <label className="ctrl-text">
            <span className="ctrl-label">Blend Mode</span>
            <select value={selected.blendMode}
              onChange={(e) => patchLayer(selected.id, { blendMode: e.target.value as BlendMode })}>
              {BLEND_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <Slider label="Opacity" value={selected.opacity} min={0} max={1} step={0.01}
            onChange={(opacity) => patchLayer(selected.id, { opacity })} />
          <Slider label="Temporal Delay" value={selected.delay} min={0} max={maxDelay} step={1} digits={0}
            onChange={(delay) => patchLayer(selected.id, { delay })} />
          <Slider label="Invert" value={selected.invert} min={0} max={1} step={0.01}
            onChange={(invert) => patchLayer(selected.id, { invert })} />
          <Slider label="Brightness" value={selected.brightness} min={-0.8} max={0.8} step={0.01}
            onChange={(brightness) => patchLayer(selected.id, { brightness })} />
          <Slider label="Contrast" value={selected.contrast} min={0.2} max={3} step={0.05}
            onChange={(contrast) => patchLayer(selected.id, { contrast })} />
          <Slider label="Scale" value={selected.transform.scale} min={0.4} max={2} step={0.02}
            onChange={(scale) => patchTransform(selected.id, { scale })} />
          <Slider label="Position X" value={selected.transform.x} min={-0.5} max={0.5} step={0.01}
            onChange={(x) => patchTransform(selected.id, { x })} />
          <Slider label="Position Y" value={selected.transform.y} min={-0.5} max={0.5} step={0.01}
            onChange={(y) => patchTransform(selected.id, { y })} />
          <Slider label="Rotation" value={selected.transform.rotation} min={-3.14} max={3.14} step={0.02}
            onChange={(rotation) => patchTransform(selected.id, { rotation })} />
          <Toggle label="Enabled" checked={selected.enabled}
            onChange={(enabled) => patchLayer(selected.id, { enabled })} />
        </Section>
      )}

      {selected && (
        <Section title="Layer Effect Stack" subtitle="Applied to this layer only" defaultOpen={false}>
          {(['neonMotion', 'outline', 'silhouette', 'rgbMotion'] as EffectId[]).map((id) => (
            <Slider key={id} label={EFFECT_LABELS[id]} value={selected.effects[id] ?? 0}
              min={0} max={1} step={0.01}
              onChange={(v) => patchEffect(selected.id, id, v)} />
          ))}
        </Section>
      )}
    </div>
  );
}
