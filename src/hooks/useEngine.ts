import { useCallback, useEffect, useRef, useState } from 'react';
import { Engine } from '../engine/Engine';
import { cloneSettings, DEFAULT_SETTINGS, defaultLayers } from '../core/defaults';
import type {
  CameraConstraints,
  EngineSettings,
  ExportOptions,
  Layer,
  PerformanceMetrics,
  Preset,
  RecordingState,
  SourceCapabilities,
  SourceError,
  SourceKind,
} from '../core/types';

const EMPTY_RECORDING: RecordingState = {
  active: false, paused: false, elapsedMs: 0, mimeType: '', sizeBytes: 0, error: null,
};

export interface EngineState {
  engine: Engine | null;
  settings: EngineSettings;
  layers: Layer[];
  metrics: PerformanceMetrics | null;
  recording: RecordingState;
  sourceKind: SourceKind | null;
  capabilities: SourceCapabilities | null;
  backend: 'webgl2' | 'canvas2d';
  sourceError: SourceError | null;
  fallbackReason: string | null;
}

export function useEngine(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  overlayRef?: React.RefObject<HTMLCanvasElement | null>,
) {
  const engineRef = useRef<Engine | null>(null);
  const [state, setState] = useState<EngineState>({
    engine: null,
    settings: null as unknown as EngineSettings,
    layers: [],
    metrics: null,
    recording: EMPTY_RECORDING,
    sourceKind: null,
    capabilities: null,
    backend: 'webgl2',
    sourceError: null,
    fallbackReason: null,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let engine: Engine;
    try {
      engine = new Engine({
        canvas,
        overlayCanvas: overlayRef?.current ?? undefined,
        autoStartDemo: true,
        onBackendFallback: (reason) => setState((s) => ({ ...s, backend: 'canvas2d', fallbackReason: reason })),
        onCanvasReplaced: (replacement) => { canvasRef.current = replacement; },
      });
    } catch (err) {
      setState((s) => ({
        ...s,
        settings: s.settings ?? cloneSettings(DEFAULT_SETTINGS),
        layers: s.layers.length ? s.layers : defaultLayers(),
        sourceError: { code: 'EngineInitError', message: err instanceof Error ? err.message : String(err) },
      }));
      return;
    }
    engineRef.current = engine;
    engine.onBackendFallback((reason) => {
      setState((s) => ({ ...s, backend: 'canvas2d', fallbackReason: reason }));
    });

    const offs = [
      engine.bus.on('settings', (settings) => setState((s) => ({ ...s, settings }))),
      engine.bus.on('layers', (layers) => setState((s) => ({ ...s, layers }))),
      engine.bus.on('metrics', (metrics) => setState((s) => ({ ...s, metrics }))),
      engine.bus.on('recording', (recording) => setState((s) => ({ ...s, recording }))),
      engine.bus.on('source', ({ kind, capabilities, error }) => setState((s) => ({
        ...s,
        sourceKind: capabilities ? capabilities.kind : (error ? s.sourceKind : kind),
        capabilities,
        // Demo fallback after a source failure must not hide the original error.
        sourceError: error ?? (kind === 'demo' && s.sourceError ? s.sourceError : null),
      }))),
      engine.bus.on('error', (sourceError) => setState((s) => ({ ...s, sourceError }))),
      engine.bus.on('backend', (backend) => setState((s) => ({ ...s, backend }))),
    ];
    setState((s) => ({
      ...s,
      engine,
      settings: engine.getSettings(),
      layers: engine.getLayers(),
      backend: engine.getBackend(),
      metrics: engine.getMetrics(),
      sourceKind: engine.getSourceKind(),
      recording: engine.getRecordingState(),
    }));

    return () => {
      offs.forEach((off) => off());
      engine.dispose();
      engineRef.current = null;
    };
  }, [canvasRef, overlayRef]);

  const updateSettings = useCallback((patch: Partial<EngineSettings>) => {
    engineRef.current?.setSettings(patch);
  }, []);

  const updateLayers = useCallback((layers: Layer[]) => {
    engineRef.current?.setLayers(layers);
  }, []);

  const loadPreset = useCallback((preset: Preset) => {
    engineRef.current?.loadPreset(preset);
  }, []);

  const resetSettings = useCallback(() => {
    engineRef.current?.resetSettings();
  }, []);

  const resetBackground = useCallback(() => {
    engineRef.current?.resetBackground();
  }, []);

  const setViewport = useCallback((w: number, h: number) => {
    engineRef.current?.setViewport(w, h);
  }, []);

  const selectSource = useCallback(async (kind: SourceKind, options?: { camera?: Partial<CameraConstraints>; file?: File }) => {
    setState((s) => ({ ...s, sourceError: null }));
    return engineRef.current?.setSource(kind, options) ?? null;
  }, []);

  const switchCamera = useCallback(async () => {
    return engineRef.current?.switchCamera() ?? null;
  }, []);

  const setCameraConstraints = useCallback(async (patch: Partial<CameraConstraints>) => {
    await engineRef.current?.setCameraConstraints(patch);
  }, []);

  const stopSource = useCallback(() => {
    engineRef.current?.stopSource();
  }, []);

  const videoControl = useCallback((action: 'play' | 'pause' | 'seek' | 'rate' | 'step', value?: number) => {
    engineRef.current?.videoControl(action, value);
  }, []);

  const snapshot = useCallback((options?: ExportOptions) => {
    return engineRef.current?.snapshot(options) ?? Promise.resolve({ filename: 'snapshot.png', blob: new Blob() });
  }, []);

  const startRecording = useCallback((options?: { fps?: number; bitsPerSecond?: number; mimeType?: string }) => {
    engineRef.current?.startRecording(options);
  }, []);

  const stopRecording = useCallback(async () => {
    return engineRef.current?.stopRecording() ?? null;
  }, []);

  const pauseRecording = useCallback(() => engineRef.current?.pauseRecording(), []);
  const resumeRecording = useCallback(() => engineRef.current?.resumeRecording(), []);

  return {
    ...state,
    updateSettings,
    updateLayers,
    loadPreset,
    resetSettings,
    resetBackground,
    setViewport,
    selectSource,
    switchCamera,
    setCameraConstraints,
    stopSource,
    videoControl,
    snapshot,
    startRecording,
    stopRecording,
    pauseRecording,
    resumeRecording,
  };
}

export type EngineApi = ReturnType<typeof useEngine>;
