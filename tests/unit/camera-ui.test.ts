// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../../src/app/App';

const ctx2d = () => ({
  fillStyle: '#000', strokeStyle: '#000', globalAlpha: 1, globalCompositeOperation: 'source-over',
  lineWidth: 1, font: '10px monospace',
  fillRect() {}, clearRect() {}, strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
  arc() {}, stroke() {}, fill() {}, fillText() {},
  drawImage() {}, save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
  createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
  getImageData: (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
  putImageData() {},
  createRadialGradient: () => ({ addColorStop() {} }),
});

let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLDivElement | null = null;

function textIncludes(needle: string): boolean {
  return host?.textContent?.includes(needle) ?? false;
}

function button(text: string): HTMLButtonElement {
  const btn = Array.from(host!.querySelectorAll('button')).find((b) => b.textContent?.includes(text));
  if (!btn) throw new Error(`Button not found: ${text}`);
  return btn;
}

function tab(label: string): HTMLButtonElement {
  const btn = Array.from(host!.querySelectorAll('nav.tabbar button'))
    .find((b) => b.textContent?.trim().endsWith(label));
  if (!btn) throw new Error(`Tab not found: ${label}`);
  return btn as HTMLButtonElement;
}

function click(text: string) {
  act(() => button(text).click());
}

async function flush() {
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
}

function stubCamera(gum: ReturnType<typeof vi.fn>) {
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: gum }, configurable: true });
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  HTMLCanvasElement.prototype.getContext = ((kind: string) =>
    kind === '2d' ? ctx2d() : null) as unknown as HTMLCanvasElement['getContext'];
  HTMLCanvasElement.prototype.captureStream = (() => ({
    getTracks: () => [], getVideoTracks: () => [], getAudioTracks: () => [],
  })) as unknown as HTMLCanvasElement['captureStream'];
  HTMLMediaElement.prototype.play = (() => Promise.resolve()) as unknown as HTMLMediaElement['play'];
  HTMLMediaElement.prototype.pause = (() => {}) as unknown as HTMLMediaElement['pause'];
  HTMLVideoElement.prototype.play = (() => Promise.resolve()) as unknown as HTMLVideoElement['play'];
  HTMLVideoElement.prototype.pause = (() => {}) as unknown as HTMLVideoElement['pause'];
});

function mountApp() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(createElement(App)));
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  vi.unstubAllGlobals();
});

describe('reported symptoms: settings, camera, layers', () => {
  it('settings panel renders diagnostics and every control is interactive', () => {
    mountApp();
    act(() => tab('Settings').click());
    expect(textIncludes('Secure Context')).toBe(true);
    expect(textIncludes('Camera API')).toBe(true);
    expect(textIncludes('Permission')).toBe(true);
    expect(textIncludes('Camera Track')).toBe(true);
    expect(button('Clear Cache & Reload')).toBeTruthy();
    const slider = host!.querySelector<HTMLInputElement>('input[type="range"]');
    expect(slider).toBeTruthy();
    const before = slider!.value;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(slider!, String(Number(before) + 0.1));
      slider!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(slider!.value).not.toBe(before);
  });

  it('camera click acquires stream and activates camera source', async () => {
    const track = { kind: 'video', readyState: 'live', stop: vi.fn(), applyConstraints: vi.fn(), onended: null };
    const stream = new MediaStream();
    Object.defineProperties(stream, {
      getTracks: { value: () => [track] },
      getVideoTracks: { value: () => [track] },
      getAudioTracks: { value: () => [] },
    });
    const gum = vi.fn().mockResolvedValue(stream);
    stubCamera(gum);
    mountApp();

    await act(async () => { button('Camera').click(); });
    await flush();
    expect(gum).toHaveBeenCalledTimes(1);
    expect(host!.querySelector('.source-card.active')?.textContent).toContain('Camera');
    expect(button('Flip Camera')).toBeTruthy();
    expect(textIncludes('Camera (environment)')).toBe(true);
    expect(document.querySelectorAll('video').length).toBeGreaterThan(0);
    expect(document.querySelector('video')?.srcObject).toBeTruthy();
  });

  it('camera denial shows exact error and keeps demo source running', async () => {
    const err = new Error('Permission denied');
    err.name = 'NotAllowedError';
    const gum = vi.fn().mockRejectedValue(err);
    stubCamera(gum);
    mountApp();

    await act(async () => { button('Camera').click(); });
    await flush();
    expect(gum).toHaveBeenCalledTimes(1);
    expect(textIncludes('NotAllowedError')).toBe(true);
    expect(textIncludes('permission denied')).toBe(true);
    expect(button('Retry Camera')).toBeTruthy();
    expect(button('Use Demo')).toBeTruthy();
    expect(textIncludes('Demo Scene')).toBe(true);
    act(() => button('Use Demo').click());
    await flush();
    expect(textIncludes('NotAllowedError')).toBe(false);
  });

  it('adds, renames and steps layer delay', () => {
    mountApp();
    click('Layers');
    expect(host!.querySelectorAll('.layer-item').length).toBe(4);
    click('+ Add Layer');
    expect(host!.querySelectorAll('.layer-item').length).toBe(5);
    const nameInput = host!.querySelector<HTMLInputElement>('input[type="text"]');
    expect(nameInput?.value).toBe('Layer 5');
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(nameInput!, 'Trails');
      nameInput!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(host!.querySelectorAll('.layer-name')[4].textContent).toBe('Trails');
    const stepper = host!.querySelectorAll<HTMLButtonElement>('.layer-delay button')[9];
    expect(stepper).toBeTruthy();
    act(() => stepper.click());
    expect(host!.querySelectorAll('.layer-delay span')[4].textContent).toBe('D5');
  });
});
