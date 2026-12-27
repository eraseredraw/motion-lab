import { useRef } from 'react';
import { BUILTIN_PRESETS } from '../core/defaults';
import type { ProcessingMode } from '../core/types';
import type { EngineApi } from '../hooks/useEngine';
import { useCameraDiagnostic } from '../hooks/useCameraDiagnostic';
import { Button, Section, Segmented, Slider, Toggle } from '../components/Controls';

export function StudioPanel({ api }: { api: EngineApi }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const { settings, capabilities, sourceKind, sourceError, metrics } = api;
  const camDiag = useCameraDiagnostic();
  if (!settings) return null;

  const onFile = (file?: File) => {
    if (file) void api.selectSource('video', { file });
  };

  return (
    <div className="stack">
      {sourceError && (
        <div className="notice notice-error">
          <strong>{sourceError.code}</strong>
          <span>{sourceError.message}</span>
          <Button onClick={() => void api.selectSource('camera')} variant="accent">Retry Camera</Button>
          <Button onClick={() => void api.selectSource('demo')}>Use Demo</Button>
        </div>
      )}
      {camDiag && (!camDiag.secure || !camDiag.api) && (
        <div className="notice notice-warn">
          Camera unavailable on <strong>{camDiag.host || 'this host'}</strong>: needs HTTPS or localhost.
          Open <strong>http://localhost:4173</strong> on this device, or serve over HTTPS for phone access.
        </div>
      )}
      {camDiag && camDiag.permission === 'denied' && (
        <div className="notice notice-warn">
          Camera permission denied — allow it in browser site settings, then tap Camera again.
        </div>
      )}

      <Section title="Source" subtitle={capabilities?.label ?? 'No source'}>
        <div className="source-grid">
          <button
            type="button"
            className={`source-card ${sourceKind === 'demo' ? 'active' : ''}`}
            onClick={() => void api.selectSource('demo')}
          >
            <span className="source-icon">◈</span>
            <span>Demo</span>
          </button>
          <button
            type="button"
            className={`source-card ${sourceKind === 'camera' ? 'active' : ''}`}
            onClick={() => void api.selectSource('camera')}
          >
            <span className="source-icon">◎</span>
            <span>Camera</span>
          </button>
          <button
            type="button"
            className={`source-card ${sourceKind === 'video' ? 'active' : ''}`}
            onClick={() => fileRef.current?.click()}
          >
            <span className="source-icon">▤</span>
            <span>Video</span>
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="video/*"
          className="hidden-input"
          onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }}
        />
        {sourceKind === 'camera' && (
          <div className="btn-row">
            <Button onClick={() => void api.switchCamera()} variant="accent">Flip Camera</Button>
            <Button onClick={() => void api.setCameraConstraints({ facingMode: api.engine?.camera.getConstraints().facingMode === 'user' ? 'environment' : 'user' })}>
              Reconnect
            </Button>
          </div>
        )}
        {sourceKind === 'video' && (
          <div className="video-transport">
            <div className="btn-row">
              <Button onClick={() => api.videoControl('pause')} variant="accent">Pause</Button>
              <Button onClick={() => api.videoControl('play')} variant="accent">Play</Button>
              <Button onClick={() => api.videoControl('step', -1)}>◀|</Button>
              <Button onClick={() => api.videoControl('step', 1)}>|▶</Button>
            </div>
            <Segmented
              label="Playback speed"
              value={String(api.engine?.video.element.playbackRate ?? 1)}
              options={[
                { value: '0.25', label: '0.25×' },
                { value: '0.5', label: '0.5×' },
                { value: '1', label: '1×' },
                { value: '2', label: '2×' },
              ]}
              onChange={(v) => api.videoControl('rate', Number(v))}
            />
          </div>
        )}
        {capabilities && (
          <div className="stats-grid">
            <Stat label="Input" value={`${capabilities.width}×${capabilities.height}`} />
            <Stat label="Output" value={metrics ? `${metrics.outputWidth}×${metrics.outputHeight}` : '—'} />
            <Stat label="Backend" value={api.backend.toUpperCase()} />
            <Stat label="FPS" value={metrics ? metrics.fps.toFixed(0) : '—'} />
          </div>
        )}
      </Section>

      <Section title="Motion Mode" subtitle="Core analysis pipeline">
        <Segmented<ProcessingMode>
          value={settings.processingMode}
          options={[
            { value: 'difference', label: 'Diff' },
            { value: 'background', label: 'BG Sub' },
            { value: 'flow', label: 'Flow' },
            { value: 'passthrough', label: 'Raw' },
          ]}
          onChange={(processingMode) => api.updateSettings({ processingMode })}
        />
        <Slider label="Sensitivity" value={settings.diffSensitivity} min={0.2} max={4} step={0.05}
          onChange={(diffSensitivity) => api.updateSettings({ diffSensitivity })} />
        <Slider label="Threshold" value={settings.diffThreshold} min={0} max={0.6} step={0.005}
          onChange={(diffThreshold) => api.updateSettings({ diffThreshold })} />
        <div className="btn-row">
          <Button onClick={api.resetBackground} variant="accent">Reset Background</Button>
          <Button onClick={() => api.updateSettings({ invert: settings.invert > 0.5 ? 0 : 1 })}>
            Invert {settings.invert > 0.5 ? 'On' : 'Off'}
          </Button>
        </div>
      </Section>

      <Section title="Quick Presets" subtitle="Tap to configure engine" defaultOpen={false}>
        <div className="preset-chips">
          {BUILTIN_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`chip ${api.engine?.getActivePresetId() === p.id ? 'active' : ''}`}
              onClick={() => api.loadPreset(p)}
            >
              {p.name}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Analysis Overlay" subtitle="Motion regions & tracking" defaultOpen={false}>
        <Toggle label="Show Motion Regions" checked={settings.regionsEnabled}
          onChange={(regionsEnabled) => api.updateSettings({ regionsEnabled })} />
        <Slider label="Min Region Area" value={settings.regionsMinArea} min={2} max={80} step={1} digits={0}
          onChange={(regionsMinArea) => api.updateSettings({ regionsMinArea })} />
        <Slider label="Mirror Input" value={settings.mirror ? 1 : 0} min={0} max={1} step={1} digits={0}
          onChange={(v) => api.updateSettings({ mirror: v > 0.5 })} />
      </Section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="stat"><span className="stat-label">{label}</span><span className="stat-value">{value}</span></div>;
}
