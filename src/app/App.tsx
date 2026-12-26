import { useEffect, useRef, useState } from 'react';
import { Button } from '../components/Controls';
import { EffectsPanel } from '../features/EffectsPanel';
import { ExportPanel } from '../features/ExportPanel';
import { LayersPanel } from '../features/LayersPanel';
import { MotionPanel } from '../features/MotionPanel';
import { PresetsPanel } from '../features/PresetsPanel';
import { SettingsPanel } from '../features/SettingsPanel';
import { StudioPanel } from '../features/StudioPanel';
import { useEngine } from '../hooks/useEngine';
import { usePwa } from '../services/pwa';
import { formatDuration } from '../services/download';

const TABS = [
  { id: 'studio', label: 'Studio', icon: '◉' },
  { id: 'motion', label: 'Motion', icon: '◈' },
  { id: 'effects', label: 'Effects', icon: '✦' },
  { id: 'layers', label: 'Layers', icon: '▤' },
  { id: 'presets', label: 'Presets', icon: '◇' },
  { id: 'export', label: 'Export', icon: '⤓' },
  { id: 'settings', label: 'Settings', icon: '⚙' },
] as const;

type TabId = (typeof TABS)[number]['id'];

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<TabId>('studio');
  const api = useEngine(canvasRef, overlayRef);
  const pwa = usePwa();

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const ro = new ResizeObserver(() => {
      const r = stage.getBoundingClientRect();
      api.setViewport(r.width, r.height);
    });
    ro.observe(stage);
    const r = stage.getBoundingClientRect();
    api.setViewport(r.width, r.height);
    return () => ro.disconnect();
  }, [api.setViewport]);

  const toggleFullscreen = () => {
    const el = appRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  };

  const m = api.metrics;
  const rec = api.recording;

  return (
    <div className="app" ref={appRef}>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">◈</span>
          <div>
            <div className="brand-title">REAL-TIME MOTION LAB</div>
            <div className="brand-sub">LOCAL GPU STUDIO</div>
          </div>
        </div>
        <div className="topbar-right">
          <span className={`pill ${api.backend === 'webgl2' ? 'ok' : 'warn'}`}>{api.backend.toUpperCase()}</span>
          <span className="pill">{m ? `${m.fps.toFixed(0)} FPS` : '— FPS'}</span>
          <a className="pill link-pill" href="./extract.html" title="Open standalone Motion Extract PWA">EXTRACT ↗</a>
          <button type="button" className="icon-btn" onClick={toggleFullscreen} title="Fullscreen">⛶</button>
        </div>
      </header>

      {(pwa.installEvent || pwa.updateReady) && (
        <div className="notice notice-info banner">
          {pwa.updateReady ? (
            <>
              <span>App update ready</span>
              <Button onClick={pwa.applyUpdate} variant="accent">Reload</Button>
            </>
          ) : (
            <>
              <span>Install for offline studio use</span>
              <Button onClick={() => void pwa.install()} variant="accent">Install</Button>
            </>
          )}
        </div>
      )}

      <div className="stage" ref={stageRef}>
        <canvas ref={canvasRef} className="stage-canvas" />
        <canvas ref={overlayRef} className="stage-canvas overlay" />
        {m && (
          <div className="hud">
            <span>{m.outputWidth}×{m.outputHeight}</span>
            <span>{m.processingTimeMs.toFixed(1)} ms</span>
            <span>scale {Math.round(m.effectiveScale * 100)}%</span>
          </div>
        )}
        {rec.active && (
          <div className="rec-badge">
            <span className="rec-dot" /> REC {formatDuration(rec.elapsedMs)}
          </div>
        )}
      </div>

      <main className="content">
        {tab === 'studio' && <StudioPanel api={api} />}
        {tab === 'motion' && <MotionPanel api={api} />}
        {tab === 'effects' && <EffectsPanel api={api} />}
        {tab === 'layers' && <LayersPanel api={api} />}
        {tab === 'presets' && <PresetsPanel api={api} />}
        {tab === 'export' && <ExportPanel api={api} />}
        {tab === 'settings' && <SettingsPanel api={api} />}
      </main>

      <nav className="tabbar" aria-label="Sections">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={`tab ${tab === t.id ? 'active' : ''}`}
            onClick={() => setTab(t.id)}>
            <span className="tab-icon">{t.icon}</span>
            <span className="tab-label">{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
