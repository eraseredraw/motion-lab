import { useState } from 'react';
import type { PowerMode } from '../core/types';
import type { EngineApi } from '../hooks/useEngine';
import { useCameraDiagnostic } from '../hooks/useCameraDiagnostic';
import { Button, Section, Segmented, Slider, Stat, Toggle } from '../components/Controls';

export function SettingsPanel({ api }: { api: EngineApi }) {
  const s = api.settings;
  const m = api.metrics;
  const camDiag = useCameraDiagnostic();
  const [clearing, setClearing] = useState(false);

  const hardReload = async () => {
    setClearing(true);
    try {
      if (typeof caches !== 'undefined') {
        for (const key of await caches.keys()) await caches.delete(key);
      }
      if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
    } catch {
      // Best effort; reload anyway.
    }
    location.reload();
  };

  if (!s) return null;
  const cam = api.engine?.camera.getConstraints();
  const check = api.engine?.validateShaders();

  return (
    <div className="stack">
      <Section title="Performance & Quality" subtitle="Adaptive GPU pipeline">
        <Segmented<PowerMode>
          label="Power Mode"
          value={s.powerMode}
          options={[
            { value: 'low', label: 'Low' },
            { value: 'balanced', label: 'Balanced' },
            { value: 'high', label: 'High' },
          ]}
          onChange={(powerMode) => api.updateSettings({ powerMode })}
        />
        <Slider label="Resolution Scale" value={s.resolutionScale} min={0.25} max={1} step={0.05}
          onChange={(resolutionScale) => api.updateSettings({ resolutionScale })} />
        <Toggle label="Adaptive Quality" checked={s.adaptiveQuality}
          hint="Scales internal resolution when FPS drops"
          onChange={(adaptiveQuality) => api.updateSettings({ adaptiveQuality })} />
        <Toggle label="Mirror Input" checked={s.mirror}
          onChange={(mirror) => api.updateSettings({ mirror })} />
        <div className="stats-grid">
          <Stat label="FPS" value={m ? m.fps.toFixed(1) : '—'} />
          <Stat label="Frame Time" value={m ? `${m.frameTimeMs.toFixed(1)} ms` : '—'} />
          <Stat label="Process" value={m ? `${m.processingTimeMs.toFixed(1)} ms` : '—'} />
          <Stat label="Render" value={m ? `${m.renderTimeMs.toFixed(1)} ms` : '—'} />
          <Stat label="Latency" value={m ? `${m.pipelineLatencyMs.toFixed(1)} ms` : '—'} />
          <Stat label="Dropped" value={m ? String(m.droppedFrames) : '—'} />
          <Stat label="Effective Scale" value={m ? `${Math.round(m.effectiveScale * 100)}%` : '—'} />
          <Stat label="Quality Level" value={m ? `${Math.round(m.qualityLevel * 100)}%` : '—'} />
          <Stat label="Frames" value={m ? String(m.framesProcessed) : '—'} />
          <Stat label="Regions" value={m ? String(m.regions.length) : '—'} />
        </div>
      </Section>

      <Section title="Camera Settings" subtitle="Applied on next camera start" defaultOpen={false}>
        <Segmented
          label="Facing"
          value={cam?.facingMode ?? 'environment'}
          options={[{ value: 'environment', label: 'Rear' }, { value: 'user', label: 'Front' }]}
          onChange={(facingMode) => void api.setCameraConstraints({ facingMode: facingMode as 'user' | 'environment' })}
        />
        <Segmented
          label="Capture Resolution"
          value={cam?.resolution ?? 'medium'}
          options={[
            { value: 'low', label: '640p' },
            { value: 'medium', label: '720p' },
            { value: 'high', label: 'HD' },
            { value: 'ultra', label: 'FHD' },
          ]}
          onChange={(resolution) => void api.setCameraConstraints({ resolution: resolution as 'low' | 'medium' | 'high' | 'ultra' })}
        />
        <Slider label="Target Frame Rate" value={cam?.frameRate ?? 30} min={15} max={60} step={5} digits={0}
          onChange={(frameRate) => void api.setCameraConstraints({ frameRate })} />
      </Section>

      <Section title="Diagnostics" subtitle="Runtime health & recovery" defaultOpen={false}>
        <div className="stats-grid">
          <Stat label="Backend" value={api.backend.toUpperCase()} />
          <Stat label="Shaders" value={check?.ok ? 'OK' : `${check?.errors.length ?? 0} errors`} />
          <Stat label="Input" value={m ? `${m.inputWidth}×${m.inputHeight}` : '—'} />
          <Stat label="Output" value={m ? `${m.outputWidth}×${m.outputHeight}` : '—'} />
          <Stat label="Secure Context" value={camDiag ? (camDiag.secure ? 'YES' : 'NO') : '—'} />
          <Stat label="Camera API" value={camDiag ? (camDiag.api ? 'OK' : 'BLOCKED') : '—'} />
          <Stat label="Permission" value={camDiag?.permission ?? '—'} />
          <Stat label="Camera Track" value={api.engine?.camera.getVideoTracks?.()[0]?.readyState ?? '—'} />
        </div>
        {camDiag && (!camDiag.secure || !camDiag.api) && (
          <div className="notice notice-warn">
            Camera blocked: open via <strong>http://localhost:4173</strong> (not a LAN IP) or HTTPS.
          </div>
        )}
        {camDiag && camDiag.permission === 'denied' && (
          <div className="notice notice-warn">
            Camera permission denied. Allow camera access in browser site settings, then tap Camera again.
          </div>
        )}
        {api.sourceError && <div className="notice notice-error">{api.sourceError.code}: {api.sourceError.message}</div>}
        {api.fallbackReason && <div className="notice notice-warn">Canvas2D fallback: {api.fallbackReason}</div>}
        {check && !check.ok && <div className="notice notice-error">{check.errors.join('\n')}</div>}
        <div className="btn-row">
          <Button onClick={() => api.engine?.loseContextForTest()} disabled={api.backend !== 'webgl2'}>
            Test Context Loss
          </Button>
          <Button onClick={api.resetBackground}>Reset Background</Button>
          <Button onClick={() => void hardReload()}>{clearing ? 'Reloading…' : 'Clear Cache & Reload'}</Button>
        </div>
      </Section>
    </div>
  );
}
