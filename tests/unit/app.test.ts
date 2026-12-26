// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../../src/app/App';
import { ExtractApp } from '../../src/extract/ExtractApp';

const ctx2d = () => ({
  fillStyle: '#000', globalAlpha: 1, globalCompositeOperation: 'source-over',
  fillRect() {}, clearRect() {}, strokeRect() {}, beginPath() {}, arc() {}, fill() {}, fillText() {},
  drawImage() {}, save() {}, restore() {}, translate() {}, scale() {},
  createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
  getImageData: (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
  putImageData() {},
});

let root: ReturnType<typeof createRoot> | null = null;
let host: HTMLDivElement | null = null;

function mount(component: () => ReturnType<typeof createElement>) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  HTMLCanvasElement.prototype.getContext = ((kind: string) =>
    kind === '2d' ? ctx2d() : null) as unknown as HTMLCanvasElement['getContext'];
  HTMLCanvasElement.prototype.captureStream = (() => ({
    getTracks: () => [], getVideoTracks: () => [], getAudioTracks: () => [],
  })) as unknown as HTMLCanvasElement['captureStream'];
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(component()));
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  vi.unstubAllGlobals();
});

function button(text: string): HTMLButtonElement {
  const btn = Array.from(host!.querySelectorAll('button')).find((b) => b.textContent?.includes(text));
  if (!btn) throw new Error(`Button not found: ${text}`);
  return btn;
}

function click(text: string) {
  act(() => button(text).click());
}

describe('Studio interactive UI', () => {
  beforeEach(() => mount(() => createElement(App)));

  it('switches tabs, adds layers and updates layer stack', () => {
    expect(host!.querySelectorAll('.tab').length).toBe(7);
    click('Layers');
    expect(host!.querySelectorAll('.layer-item').length).toBe(4);
    click('+ Add Layer');
    expect(host!.querySelectorAll('.layer-item').length).toBe(5);
    expect(host!.querySelectorAll('.layer-name')[4].textContent).toBe('Layer 5');
  });

  it('changes motion mode via Studio segmented control', () => {
    const bg = Array.from(host!.querySelectorAll('button.seg')).find((b) => b.textContent?.trim() === 'BG Sub') as HTMLButtonElement | undefined;
    expect(bg).toBeTruthy();
    act(() => bg!.click());
    expect(bg!.className).toContain('active');
  });

  it('links to Extract PWA', () => {
    expect(host!.querySelector('a.link-pill')?.getAttribute('href')).toBe('./extract.html');
  });
});

describe('Extract PWA interactive UI', () => {
  beforeEach(() => mount(() => createElement(ExtractApp)));

  it('exposes full layer stack with per-layer delay', () => {
    expect(host!.querySelectorAll('.tab').length).toBe(4);
    click('Layers');
    expect(host!.querySelectorAll('.layer-item').length).toBe(4);
    expect(host!.querySelectorAll('.layer-delay').length).toBe(4);
    click('+ Add Layer');
    expect(host!.querySelectorAll('.layer-item').length).toBe(5);
  });

  it('recipe tap reconfigures the delayed layer stack and settings', () => {
    const recipe = Array.from(host!.querySelectorAll('.recipe-card'))
      .find((b) => b.textContent?.includes('Temporal Trails')) as HTMLButtonElement;
    expect(recipe).toBeTruthy();
    act(() => recipe.click());
    expect(recipe.className).toContain('active');
    click('Layers');
    expect(host!.querySelectorAll('.layer-item').length).toBe(5);
    expect(host!.querySelectorAll('.layer-delay span').length).toBe(5);
    expect(Array.from(host!.querySelectorAll('.layer-delay span')).map((s) => s.textContent))
      .toEqual(['D0', 'D0', 'D1', 'D2', 'D3']);
  });
});
