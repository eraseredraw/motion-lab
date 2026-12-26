import { useState } from 'react';
import type { EngineApi } from '../hooks/useEngine';
import { Button, Section, Segmented, Slider, Toggle, Stat } from '../components/Controls';
import { downloadBlob, formatBytes, formatDuration } from '../services/download';

export function ExportPanel({ api }: { api: EngineApi }) {
  const [format, setFormat] = useState<'png' | 'jpeg'>('png');
  const [quality, setQuality] = useState(0.94);
  const [fps, setFps] = useState(30);
  const [bitrate, setBitrate] = useState(4);
  const [mimeType, setMimeType] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rec = api.recording;
  const mimeTypes = api.engine?.getSupportedRecordingMimeTypes() ?? [];

  const takeSnapshot = async () => {
    setBusy(true);
    try {
      const { blob, filename } = await api.snapshot({ format, quality });
      downloadBlob(blob, filename.replace(/\.(png|jpg|jpeg)$/, `.${format === 'jpeg' ? 'jpg' : 'png'}`));
      setStatus(`Snapshot saved (${formatBytes(blob.size)})`);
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
      setStatus(filename ? `Recording saved: ${filename}` : 'Recording stopped (no data)');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      {status && <div className="notice notice-info">{status}</div>}
      {rec.error && <div className="notice notice-error">{rec.error}</div>}

      <Section title="Snapshot" subtitle="Capture current processed frame">
        <Segmented
          label="Format"
          value={format}
          options={[{ value: 'png', label: 'PNG (lossless)' }, { value: 'jpeg', label: 'JPEG' }]}
          onChange={(v) => setFormat(v as 'png' | 'jpeg')}
        />
        {format === 'jpeg' && (
          <Slider label="JPEG Quality" value={quality} min={0.5} max={1} step={0.01}
            onChange={setQuality} />
        )}
        <Button onClick={() => void takeSnapshot()} variant="accent" disabled={busy}>
          Save Snapshot
        </Button>
      </Section>

      <Section title="Video Recording" subtitle="WebM / MP4 via MediaRecorder" badge={rec.active ? 'REC' : undefined}>
        <div className="stats-grid">
          <Stat label="Status" value={rec.active ? (rec.paused ? 'PAUSED' : 'RECORDING') : 'IDLE'} />
          <Stat label="Elapsed" value={formatDuration(rec.elapsedMs)} />
          <Stat label="Size" value={formatBytes(rec.sizeBytes)} />
          <Stat label="Codec" value={rec.mimeType || '—'} />
        </div>
        <Slider label="Target FPS" value={fps} min={15} max={60} step={5} digits={0}
          onChange={setFps} />
        <Slider label="Bitrate" value={bitrate} min={0.8} max={12} step={0.4} digits={1} unit=" Mbps"
          onChange={setBitrate} />
        {mimeTypes.length > 0 && (
          <label className="ctrl-text">
            <span className="ctrl-label">MIME Type</span>
            <select value={mimeType} onChange={(e) => setMimeType(e.target.value)}>
              <option value="">Auto (best available)</option>
              {mimeTypes.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
        )}
        <Toggle label="Include Source Audio" checked={api.settings?.audioEnabled ?? false}
          hint="When available from camera or video file"
          onChange={(audioEnabled) => api.updateSettings({ audioEnabled })} />
        <div className="btn-row">
          {!rec.active ? (
            <Button variant="danger" onClick={() => api.startRecording({ fps, bitsPerSecond: Math.round(bitrate * 1_000_000), mimeType: mimeType || undefined })}>
              ● Start Recording
            </Button>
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

      <Section title="Privacy" subtitle="Local-only processing" defaultOpen={false}>
        <p className="muted">
          Camera frames, video files, presets and recordings stay on this device. No upload,
          no remote inference, no analytics. Service worker caches only the app shell.
        </p>
      </Section>
    </div>
  );
}
