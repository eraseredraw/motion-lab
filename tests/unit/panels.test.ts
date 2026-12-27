// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { cloneSettings, DEFAULT_SETTINGS, defaultLayers } from '../../src/core/defaults';
import type { Layer } from '../../src/core/types';
import { EffectsPanel } from '../../src/features/EffectsPanel';
import { ExportPanel } from '../../src/features/ExportPanel';
import { LayersPanel } from '../../src/features/LayersPanel';
import { MotionPanel } from '../../src/features/MotionPanel';
import { PresetsPanel } from '../../src/features/PresetsPanel';
import { SettingsPanel } from '../../src/features/SettingsPanel';
import { StudioPanel } from '../../src/features/StudioPanel';

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.prompt = () => 'Renamed Preset';
  vi.stubGlobal('URL', Object.assign(URL, {
    createObjectURL: () => 'blob:mock',
    revokeObjectURL: () => {},
  }));
});
beforeEach(() => localStorage.clear());

function makeApi() {
  const engine = {
    camera: { getConstraints: () => ({ facingMode: 'environment', resolution: 'medium', frameRate: 30 }), getVideoTracks: () => [] },
    video: { element: { playbackRate: 1 } },
    getActivePresetId: () => 'classic-difference',
    getSettings: () => cloneSettings(DEFAULT_SETTINGS),
    getLayers: () => defaultLayers(),
    validateShaders: () => ({ ok: true, errors: [] }),
    getSupportedRecordingMimeTypes: () => ['video/webm;codecs=vp9'],
    loseContextForTest: vi.fn(),
  };
  return {
    engine,
    settings: cloneSettings(DEFAULT_SETTINGS),
    layers: defaultLayers(),
    metrics: null,
    recording: { active: false, paused: false, elapsedMs: 0, mimeType: '', sizeBytes: 0, error: null },
    backend: 'webgl2',
    fallbackReason: null,
    sourceKind: 'demo' as const,
    capabilities: null,
    sourceError: null,
    updateSettings: vi.fn(),
    updateLayers: vi.fn(),
    loadPreset: vi.fn(),
    resetSettings: vi.fn(),
    resetBackground: vi.fn(),
    setViewport: vi.fn(),
    selectSource: vi.fn(),
    switchCamera: vi.fn(),
    setCameraConstraints: vi.fn(),
    stopSource: vi.fn(),
    videoControl: vi.fn(),
    snapshot: vi.fn().mockResolvedValue({ blob: new Blob(['x']), filename: 'frame.png' }),
    startRecording: vi.fn(),
    stopRecording: vi.fn().mockResolvedValue('rec.webm'),
    pauseRecording: vi.fn(),
    resumeRecording: vi.fn(),
  };
}

type Api = ReturnType<typeof makeApi>;

function mountPanel(panel: (api: Api) => ReturnType<typeof createElement>) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  const api = makeApi();
  const render = () => act(() => root.render(panel(api)));
  const baseUpdateLayers = api.updateLayers;
  api.updateLayers = vi.fn((next: Layer[]) => { api.layers = next; render(); baseUpdateLayers(next); });
  render();
  return {
    host,
    api,
    render,
    unmount() { act(() => root.unmount()); host.remove(); },
  };
}

function spyCounts(api: Api): number {
  const fns = [
    api.updateSettings, api.updateLayers, api.loadPreset, api.resetSettings,
    api.resetBackground, api.selectSource, api.switchCamera, api.setCameraConstraints,
    api.videoControl, api.snapshot, api.startRecording, api.stopRecording,
    api.pauseRecording, api.resumeRecording,
    api.engine.loseContextForTest,
  ];
  return fns.reduce((sum, fn) => sum + ((fn as { mock?: { calls: unknown[] } }).mock?.calls.length ?? 0), 0);
}

function setInput(el: HTMLInputElement | HTMLSelectElement, value: string) {
  if (el instanceof HTMLSelectElement) {
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
    setter?.call(el, value);
    act(() => {
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    return;
  }
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(el, value);
  act(() => {
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

/** Every button, slider, toggle, select and text input must cause an API call or DOM state change. */
function auditControls(name: string, panel: (api: Api) => ReturnType<typeof createElement>) {
  // Fresh mount per control so panel collapse/remount never detaches a node under test.
  const probe = mountPanel(panel);
  const buttonCount = probe.host.querySelectorAll('button').length;
  const inputCount = probe.host.querySelectorAll('input:not([type="file"])').length;
  probe.unmount();
  expect(buttonCount, `${name}: buttons`).toBeGreaterThan(0);

  for (let i = 0; i < buttonCount; i++) {
    const ui = mountPanel(panel);
    const btn = ui.host.querySelectorAll('button')[i];
    const label = btn?.textContent?.trim() ?? `#${i}`;
    // Already-selected segmented options and boundary-disabled steppers are intentional no-ops.
    if (btn.disabled || btn.classList.contains('active')) { ui.unmount(); continue; }
    // Video source card triggers the hidden file input rather than an API call.
    const fileClick = btn.classList.contains('source-card') && btn.textContent?.includes('Video')
      ? vi.spyOn(HTMLInputElement.prototype, 'click') : null;
    const before = spyCounts(ui.api);
    const html = ui.host.innerHTML;
    act(() => btn.click());
    const after = spyCounts(ui.api);
    const triggeredFilePicker = !!fileClick?.mock.results.some((r) => r.type === 'return');
    fileClick?.mockRestore();
    expect(after > before || ui.host.innerHTML !== html || triggeredFilePicker, `${name}: dead button "${label}"`).toBe(true);
    ui.unmount();
  }

  for (let i = 0; i < inputCount; i++) {
    const ui = mountPanel(panel);
    const input = ui.host.querySelectorAll<HTMLInputElement>('input:not([type="file"])')[i];
    const label = `${input.tagName}#${i}[${input.getAttribute('type') ?? ''}]`;
    const before = spyCounts(ui.api);
    const html = ui.host.innerHTML;
    if (input instanceof HTMLInputElement && input.type === 'checkbox') {
      act(() => input.click());
    } else if (input instanceof HTMLInputElement && input.type === 'range') {
      setInput(input, input.value === input.max ? input.min : input.max);
    } else if (input instanceof HTMLSelectElement) {
      setInput(input, input.options[1]?.value ?? input.value);
    } else {
      setInput(input, 'test-value');
    }
    const after = spyCounts(ui.api);
    expect(after > before || ui.host.innerHTML !== html, `${name}: dead input "${label}"`).toBe(true);
    ui.unmount();
  }
}

describe('Control audit — no dead buttons or inputs', () => {
  it('EffectsPanel', () => auditControls('EffectsPanel', (api) => createElement(EffectsPanel, { api: api as never })));
  it('MotionPanel', () => auditControls('MotionPanel', (api) => createElement(MotionPanel, { api: api as never })));
  it('SettingsPanel', () => auditControls('SettingsPanel', (api) => createElement(SettingsPanel, { api: api as never })));
  it('StudioPanel', () => auditControls('StudioPanel', (api) => createElement(StudioPanel, { api: api as never })));
  it('PresetsPanel', () => auditControls('PresetsPanel', (api) => createElement(PresetsPanel, { api: api as never })));
  it('LayersPanel', () => auditControls('LayersPanel', (api) => createElement(LayersPanel, { api: api as never })));
  it('ExportPanel', () => auditControls('ExportPanel', (api) => createElement(ExportPanel, { api: api as never })));

  it('ExportPanel MIME select feeds recording options', async () => {
    const ui = mountPanel((api) => createElement(ExportPanel, { api: api as never }));
    const select = ui.host.querySelector('select')!;
    setInput(select, select.options[1].value);
    const start = Array.from(ui.host.querySelectorAll('button')).find((b) => b.textContent?.includes('Start Recording'))!;
    await act(async () => { start.click(); });
    expect(ui.api.startRecording).toHaveBeenCalledWith(expect.objectContaining({ mimeType: 'video/webm;codecs=vp9' }));
    ui.unmount();
  });
});
