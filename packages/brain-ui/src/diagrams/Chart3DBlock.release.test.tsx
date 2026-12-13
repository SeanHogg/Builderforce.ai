import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Chart3DBlock } from './Chart3DBlock';
import { DEFAULT_DIAGRAM_LABELS } from './labels';
import { resetWebglProbe } from './webglProbe';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLElement | null = null;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const render = (node: ReactNode) => act(async () => { root!.render(node); });

afterEach(() => {
  resetWebglProbe();
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  vi.restoreAllMocks();
});

const specA = JSON.stringify({ type: 'bar3d', title: 'A', data: [[1, 2], [3, 4]] });
const specB = JSON.stringify({ type: 'bar3d', title: 'B', data: [[1, 2], [3, 4]] });

describe('Chart3DBlock - a throw after the renderer exists', () => {
  it('regression: the renderer is disposed, its context released and its canvas removed, and the error is logged', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as never);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const dispose = vi.fn();
    const forceContextLoss = vi.fn();
    const domElement = document.createElement('canvas');
    class Renderer {
      domElement = domElement;
      setPixelRatio() {}
      dispose = dispose;
      forceContextLoss = forceContextLoss;
    }
    class Scene {
      constructor() { throw new Error('scene boom'); }
    }
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await render(<Chart3DBlock code={specA} loadThree={async () => ({ WebGLRenderer: Renderer, Scene }) as never} />);
    await settle();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(forceContextLoss).toHaveBeenCalledTimes(1);
    expect(domElement.isConnected).toBe(false);
    expect(logged).toHaveBeenCalledWith(expect.stringContaining('[chart3d]'), expect.any(Error));
    expect(host.textContent).toContain('scene boom');
  });

  it('regression: a fixed spec starts over instead of staying on the previous failure', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as never);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await render(<Chart3DBlock code={specA} loadThree={async () => { throw new Error('first failure'); }} />);
    await settle();
    expect(host.textContent).toContain('first failure');
    await render(<Chart3DBlock code={specB} loadThree={() => new Promise(() => {})} />);
    expect(host.textContent).not.toContain('first failure');
    expect(host.textContent).toContain(DEFAULT_DIAGRAM_LABELS.rendering);
  });
});
