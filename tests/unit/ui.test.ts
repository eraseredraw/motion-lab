// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { LayersPanel } from '../../src/features/LayersPanel';
import { defaultLayers } from '../../src/core/defaults';
import type { Layer } from '../../src/core/types';

beforeAll(() => { (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });

function mountLayers() {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  let layers = defaultLayers();
  const api = {
    get layers() { return layers; },
    get settings() { return { historyDepth: 4 }; },
    updateLayers(next: Layer[]) {
      layers = next;
      render();
    },
  };
  const render = () => {
    act(() => root.render(createElement(LayersPanel, { api: api as never })));
  };
  render();
  return {
    host,
    api,
    click(text: string) {
      const btn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent?.trim() === text);
      if (!btn) throw new Error(`Button not found: ${text}`);
      act(() => btn.click());
    },
    unmount() { act(() => root.unmount()); host.remove(); },
  };
}

describe('LayersPanel UI', () => {
  it('starts with delayed motion layers and adds new ones', () => {
    const ui = mountLayers();
    expect(ui.host.querySelectorAll('.layer-item').length).toBe(4);
    expect(ui.api.layers.map((l) => l.delay)).toEqual([0, 0, 1, 2]);
    ui.click('+ Add Layer');
    expect(ui.api.layers.length).toBe(5);
    expect(ui.host.querySelectorAll('.layer-item').length).toBe(5);
    expect(ui.api.layers[4].delay).toBe(1);
    expect(ui.api.layers[4].blendMode).toBe('screen');
    ui.unmount();
  });

  it('adjusts inline delay and deletes a layer', () => {
    const ui = mountLayers();
    const plus = ui.host.querySelectorAll('.layer-delay button')[1] as HTMLButtonElement;
    expect(plus.textContent).toBe('+');
    act(() => plus.click());
    expect(ui.api.layers[0].delay).toBe(1);
    expect(ui.host.querySelector('.layer-delay span')?.textContent).toBe('D1');
    const del = ui.host.querySelectorAll('.layer-actions button')[3] as HTMLButtonElement;
    act(() => del.click());
    expect(ui.api.layers.length).toBe(3);
    ui.unmount();
  });
});
