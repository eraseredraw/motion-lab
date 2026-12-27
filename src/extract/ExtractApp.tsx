import { useEffect, useRef, useState } from 'react';
import { LayersPanel } from '../features/LayersPanel';
import { Button, Section, Segmented, Slider, Toggle } from '../components/Controls';
import type { FlowDisplay, MaskMode, ProcessingMode } from '../core/types';
import { useCameraDiagnostic } from '../hooks/useCameraDiagnostic';
import { useEngine } from '../hooks/useEngine';
import { downloadBlob, formatBytes, formatDuration } from '../services/download';
import { usePwa } from '../services/pwa';
import { RECIPES, type ExtractRecipe } from './recipes';
import './extract.css';

type ExtractTab = 'extract' | 'layers' | 'tune' | 'output';
const NAV: Array<{ id: ExtractTab; label: string; icon: string }> = [
  { id: 'extract', label: 'Extract', icon: '◈' },
  { id: 'layers', label: 'Layers', icon: '▤' },
  { id: 'tune', label: 'Tune', icon: '◎' },
  { id: 'output', label: 'Output', icon: '⤓' },
];

export function ExtractApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const api = useEngine(canvasRef, overlayRef);
  const pwa = usePwa();
  const camDiag = useCameraDiagnostic();
  const [tab, setTab] = useState<ExtractTab>('extract');
  const [recipe, setRecipe] = useState<string>('mask');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const sync = () => {
      const r = stage.getBoundingClientRect();
      api.setViewport(r.width, r.height);
    };
    const ro = new ResizeObserver(sync);
    ro.observe(stage);
    sync();
    return () => ro.disconnect();
  }, [api.setViewport]);

  const s = api.settings;
  const m = api.metrics;
  const rec = api.recording;

  const applyRecipe = (r: ExtractRecipe) => {
    setRecipe(r.id);
    api.updateSettings({
      frameDelay: 0, channelDelay: 0, channelSeparation: 0, rgbGhosting: 0,
      ...r.patch,
    });
    if (r.layers) api.updateLayers(r.layers);
    api.resetBackground();
  };

  const takeSnapshot = async () => {
    setBusy(true);
    try {
      const { blob, filename } = await api.snapshot({ format: 'png', quality: 0.94 });
      downloadBlob(blob, filename);
      setStatus(`Saved ${filename} (${formatBytes(blob.size)})`);
    } catch (err) {
      setStatus(`Snapshot failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const stopRecording = async () => {
    setBusy(true);
    try {
      const filename = await api.stopRecording();
      setStatus(filename ? `Recording saved: ${filename}` : 'No recording data');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="extract-app">
      <header className="extract-top">
        <div className="extract-brand">
          <span className="extract-mark">◈</span>
          <div>
            <div className="extract-title">MOTION EXTRACT</div>
            <div className="extract-sub">STANDALONE PWA · LOCAL GPU</div>
          </div>
        </div>
        <div className="extract-top-right">
          <span className={`pill ${api.backend === 'webgl2' ? 'ok' : 'warn'}`}>{api.backend.toUpperCase()}</span>
          <span className="pill">{m ? `${m.fps.toFixed(0)} FPS` : '— FPS'}</span>
          <a className="pill link-pill" href="./index.html" title="Open full studio">STUDIO ↗</a>
        </div>
      </header>

      {(pwa.installEvent || pwa.updateReady) && (
        <div className="notice notice-info banner">
          {pwa.updateReady ? (
            <><span>Update ready</span><Button variant="accent" onClick={pwa.applyUpdate}>Reload</Button></>
          ) : (
            <><span>Install Motion Extract for offline use</span><Button variant="accent" onClick={() => void pwa.install()}>Install</Button></>
          )}
        </div>
      )}

      <div className="extract-stage" ref={stageRef}>
        <canvas ref={canvasRef} className="stage-canvas" />
        <canvas ref={overlayRef} className="stage-canvas overlay" />
        {m && (
          <div className="hud">
            <span>{m.outputWidth}×{m.outputHeight}</span>
            <span>{m.processingTimeMs.toFixed(1)} ms</span>
            <span>{m.regions.length} regions</span>
          </div>
        )}
        {rec.active && (
          <div className="rec-badge"><span className="rec-dot" /> REC {formatDuration(rec.elapsedMs)}</div>
        )}
      </div>

      <main className="extract-content">
        {status && <div className="notice notice-info">{status}</div>}
        {api.sourceError && (
          <div className="notice notice-error">
            <strong>{api.sourceError.code}</strong>
            <span>{api.sourceError.message}</span>
            <Button onClick={() => void api.selectSource('camera')} variant="accent">Retry Camera</Button>
            <Button onClick={() => void api.selectSource('demo')}>Demo</Button>
          </div>
        )}
        {camDiag && (!camDiag.secure || !camDiag.api) && (
          <div className="notice notice-warn">
            Camera unavailable on <strong>{camDiag.host || 'this host'}</strong>: needs HTTPS or localhost.
          </div>
        )}

        {tab === 'extract' && s && (
          <div className="stack">
            <Section title="Input" subtitle={api.capabilities?.label ?? 'Choose source'}>
              <div className="source-grid">
                <button type="button" className={`source-card ${api.sourceKind === 'demo' ? 'active' : ''}`}
                  onClick={() => void api.selectSource('demo')}>
                  <span className="source-icon">◈</span><span>Demo</span>
                </button>
                <button type="button" className={`source-card ${api.sourceKind === 'camera' ? 'active' : ''}`}
                  onClick={() => void api.selectSource('camera')}>
                  <span className="source-icon">◎</span><span>Camera</span>
                </button>
                <button type="button" className={`source-card ${api.sourceKind === 'video' ? 'active' : ''}`}
                  onClick={() => fileRef.current?.click()}>
                  <span className="source-icon">▤</span><span>Video</span>
                </button>
              </div>
              <input ref={fileRef} type="file" accept="video/*" className="hidden-input"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void api.selectSource('video', { file: f }); e.target.value = ''; }} />
              {api.sourceKind === 'camera' && (
                <div className="btn-row">
                  <Button variant="accent" onClick={() => void api.switchCamera()}>Flip Camera</Button>
                  <Button onClick={api.resetBackground}>Reset Background</Button>
                </div>
              )}
              {api.sourceKind === 'video' && (
                <div className="btn-row">
                  <Button onClick={() => api.videoControl('pause')}>Pause</Button>
                  <Button onClick={() => api.videoControl('play')}>Play</Button>
                  <Button onClick={() => api.videoControl('step', -1)}>◀|</Button>
                  <Button onClick={() => api.videoControl('step', 1)}>|▶</Button>
                </div>
              )}
            </Section>

            <Section title="Extraction Recipe" subtitle="One tap configures the pipeline" badge="PRESETS">
              <div className="recipe-grid">
                {RECIPES.map((r) => (
                  <button key={r.id} type="button"
                    className={`recipe-card ${recipe === r.id ? 'active' : ''}`}
                    onClick={() => applyRecipe(r)}>
                    {r.label}
                  </button>
                ))}
              </div>
            </Section>

            <Section title="Quick Controls" subtitle="Immediate extraction feedback">
              <Segmented<ProcessingMode>
                label="Algorithm"
                value={s.processingMode}
                options={[
                  { value: 'difference', label: 'Diff' },
                  { value: 'background', label: 'BG Sub' },
                  { value: 'flow', label: 'Flow' },
                  { value: 'passthrough', label: 'Raw' },
                ]}
                onChange={(processingMode) => api.updateSettings({ processingMode })}
              />
              <Slider label="Sensitivity" value={s.diffSensitivity} min={0.2} max={4} step={0.05}
                onChange={(diffSensitivity) => api.updateSettings({ diffSensitivity })} />
              <Slider label="Threshold" value={s.diffThreshold} min={0} max={0.6} step={0.005}
                onChange={(diffThreshold) => api.updateSettings({ diffThreshold })} />
              <Segmented<MaskMode>
                label="Mask"
                value={s.maskMode}
                options={[
                  { value: 'binary', label: 'Binary' },
                  { value: 'grayscale', label: 'Gray' },
                  { value: 'inverted', label: 'Inv' },
                  { value: 'soft', label: 'Soft' },
                ]}
                onChange={(maskMode) => api.updateSettings({ maskMode })}
              />
              <Slider label="Mask Threshold" value={s.maskThreshold} min={0} max={0.9} step={0.01}
                onChange={(maskThreshold) => api.updateSettings({ maskThreshold })} />
              <Toggle label="Track Motion Regions" checked={s.regionsEnabled}
                onChange={(regionsEnabled) => api.updateSettings({ regionsEnabled })} />
              <Button variant="accent" onClick={api.resetBackground}>Relearn Background</Button>
            </Section>
          </div>
        )}

        {tab === 'layers' && <LayersPanel api={api} />}

        {tab === 'tune' && s && (
          <div className="stack">
            <Section title="Frame Differencing">
              <Slider label="Sensitivity" value={s.diffSensitivity} min={0.2} max={4} step={0.05}
                onChange={(diffSensitivity) => api.updateSettings({ diffSensitivity })} />
              <Slider label="Threshold" value={s.diffThreshold} min={0} max={0.6} step={0.005}
                onChange={(diffThreshold) => api.updateSettings({ diffThreshold })} />
              <Slider label="Noise Reduction" value={s.diffNoiseReduction} min={0} max={1} step={0.01}
                onChange={(diffNoiseReduction) => api.updateSettings({ diffNoiseReduction })} />
              <Slider label="Smoothing" value={s.diffSmoothing} min={0} max={1} step={0.01}
                onChange={(diffSmoothing) => api.updateSettings({ diffSmoothing })} />
              <Toggle label="Normalize" checked={s.diffNormalize}
                onChange={(diffNormalize) => api.updateSettings({ diffNormalize })} />
            </Section>
            <Section title="Background Model" defaultOpen={false}>
              <Slider label="Learning Rate" value={s.bgLearningRate} min={0.001} max={0.25} step={0.001} digits={3}
                onChange={(bgLearningRate) => api.updateSettings({ bgLearningRate })} />
              <Slider label="Sensitivity" value={s.bgSensitivity} min={0.5} max={6} step={0.1} digits={1}
                onChange={(bgSensitivity) => api.updateSettings({ bgSensitivity })} />
              <Slider label="Noise Removal" value={s.bgNoiseRemoval} min={0} max={1} step={0.01}
                onChange={(bgNoiseRemoval) => api.updateSettings({ bgNoiseRemoval })} />
              <Toggle label="Shadow Handling" checked={s.bgShadowHandling}
                onChange={(bgShadowHandling) => api.updateSettings({ bgShadowHandling })} />
              <Button onClick={api.resetBackground} variant="accent">Relearn</Button>
            </Section>
            <Section title="Temporal Extraction">
              <Slider label="History Depth" value={s.historyDepth} min={2} max={8} step={1} digits={0}
                onChange={(historyDepth) => api.updateSettings({ historyDepth })} />
              <Slider label="Decay" value={s.temporalDecay} min={0} max={0.99} step={0.01}
                onChange={(temporalDecay) => api.updateSettings({ temporalDecay })} />
              <Slider label="Frame Delay" value={s.frameDelay} min={0} max={7} step={1} digits={0}
                onChange={(frameDelay) => api.updateSettings({ frameDelay })} />
              <Slider label="Trails" value={s.trailsAmount} min={0} max={1} step={0.01}
                onChange={(trailsAmount) => api.updateSettings({ trailsAmount })} />
              <Slider label="Feedback" value={s.feedbackAmount} min={0} max={0.98} step={0.01}
                onChange={(feedbackAmount) => api.updateSettings({ feedbackAmount })} />
            </Section>
            <Section title="Optical Flow" defaultOpen={false}>
              <Segmented<FlowDisplay>
                label="Display"
                value={s.flowDisplay}
                options={[
                  { value: 'off', label: 'Off' },
                  { value: 'color', label: 'Color' },
                  { value: 'magnitude', label: 'Mag' },
                  { value: 'vectors', label: 'Vectors' },
                ]}
                onChange={(flowDisplay) => api.updateSettings({ flowDisplay })}
              />
              <Slider label="Iterations" value={s.flowIterations} min={2} max={24} step={1} digits={0}
                onChange={(flowIterations) => api.updateSettings({ flowIterations })} />
              <Slider label="Regularization α" value={s.flowAlpha} min={0.02} max={2} step={0.02}
                onChange={(flowAlpha) => api.updateSettings({ flowAlpha })} />
              <Slider label="Vector Gain" value={s.flowGain} min={0.5} max={12} step={0.5} digits={1}
                onChange={(flowGain) => api.updateSettings({ flowGain })} />
            </Section>
            <Section title="Region Tracking" defaultOpen={false}>
              <Toggle label="Show Regions" checked={s.regionsEnabled}
                onChange={(regionsEnabled) => api.updateSettings({ regionsEnabled })} />
              <Slider label="Min Area" value={s.regionsMinArea} min={2} max={80} step={1} digits={0}
                onChange={(regionsMinArea) => api.updateSettings({ regionsMinArea })} />
              <Toggle label="Mirror Input" checked={s.mirror}
                onChange={(mirror) => api.updateSettings({ mirror })} />
            </Section>
          </div>
        )}

        {tab === 'output' && (
          <div className="stack">
            <Section title="Snapshot" subtitle="Current extracted frame as PNG">
              <Button variant="accent" disabled={busy} onClick={() => void takeSnapshot()}>Save PNG</Button>
            </Section>
            <Section title="Record Extraction" subtitle="MediaRecorder on final canvas" badge={rec.active ? 'REC' : undefined}>
              <div className="stats-grid">
                <div className="stat"><span className="stat-label">Status</span><span className="stat-value">{rec.active ? (rec.paused ? 'PAUSED' : 'REC') : 'IDLE'}</span></div>
                <div className="stat"><span className="stat-label">Elapsed</span><span className="stat-value">{formatDuration(rec.elapsedMs)}</span></div>
                <div className="stat"><span className="stat-label">Size</span><span className="stat-value">{formatBytes(rec.sizeBytes)}</span></div>
                <div className="stat"><span className="stat-label">Codec</span><span className="stat-value">{rec.mimeType || '—'}</span></div>
              </div>
              <div className="btn-row">
                {!rec.active ? (
                  <Button variant="danger" onClick={() => api.startRecording({ fps: 30, bitsPerSecond: 4_000_000 })}>● Start Recording</Button>
                ) : (
                  <>
                    <Button variant="danger" disabled={busy} onClick={() => void stopRecording()}>■ Stop & Save</Button>
                    {rec.paused
                      ? <Button variant="accent" onClick={api.resumeRecording}>▶ Resume</Button>
                      : <Button onClick={api.pauseRecording}>⏸ Pause</Button>}
                  </>
                )}
              </div>
            </Section>
            <Section title="Engine Health" defaultOpen={false}>
              <div className="stats-grid">
                <div className="stat"><span className="stat-label">Backend</span><span className="stat-value">{api.backend.toUpperCase()}</span></div>
                <div className="stat"><span className="stat-label">Frame</span><span className="stat-value">{m ? `${m.frameTimeMs.toFixed(1)} ms` : '—'}</span></div>
                <div className="stat"><span className="stat-label">Latency</span><span className="stat-value">{m ? `${m.pipelineLatencyMs.toFixed(1)} ms` : '—'}</span></div>
                <div className="stat"><span className="stat-label">Scale</span><span className="stat-value">{m ? `${Math.round(m.effectiveScale * 100)}%` : '—'}</span></div>
              </div>
              {api.fallbackReason && <div className="notice notice-warn">Canvas2D fallback: {api.fallbackReason}</div>}
              <Button onClick={() => api.updateSettings({ powerMode: s?.powerMode === 'low' ? 'high' : 'low' })}>
                Toggle Power Mode ({s?.powerMode})
              </Button>
            </Section>
            <Section title="Privacy" defaultOpen={false}>
              <p className="muted">All extraction happens on-device. No uploads, no analytics. Only the app shell is cached for offline use.</p>
            </Section>
          </div>
        )}
      </main>

      <nav className="extract-nav" aria-label="Motion Extract sections">
        {NAV.map((n) => (
          <button key={n.id} type="button" className={`tab ${tab === n.id ? 'active' : ''}`}
            onClick={() => setTab(n.id)}>
            <span className="tab-icon">{n.icon}</span>
            <span className="tab-label">{n.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
