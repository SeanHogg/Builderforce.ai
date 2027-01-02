// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ reachable: false }));
vi.mock('@/lib/originReachability', () => ({ isOriginReachable: async () => net.reachable }));
const reported = vi.hoisted(() => vi.fn());
vi.mock('@/lib/reportError', async (original) => ({
  ...(await original<typeof import('@/lib/reportError')>()),
  reportRenderCrash: reported,
}));

import { chunkRecoveryAlreadyAttempted, onNewVersionNotice } from '@/lib/chunkErrorRecovery';
import { ErrorBoundary } from './ErrorBoundary';
import { bootSurface, optionalSurface, requiredSurface } from './recoverableSurface';

const chunkError = () => Object.assign(new Error('Loading chunk 7 failed.'), { name: 'ChunkLoadError' });

/** What `dynamic(..., { ssr: false })` builds: `React.lazy` (cached rejection included) in its own Suspense. */
function chunk() {
  const state = { failure: chunkError() as Error | null };
  const load = vi.fn(async () => {
    if (state.failure) throw state.failure;
    return { default: () => <p>the surface</p> };
  });
  const create = () => {
    const Lazy = lazy(load);
    return function Split() {
      return <Suspense fallback={null}><Lazy /></Suspense>;
    };
  };
  return { state, load, create };
}

/** The page around the surface: a composer with text the person has typed. */
function renderPage(surface: ReactNode) {
  const view = render(<ErrorBoundary><textarea aria-label="composer" />{surface}</ErrorBoundary>);
  const composer = screen.getByLabelText<HTMLTextAreaElement>('composer');
  fireEvent.change(composer, { target: { value: 'half a thought' } });
  const expectUntouched = () => {
    expect(screen.getByLabelText('composer')).toBe(composer);
    expect(composer.value).toBe('half a thought');
  };
  return { ...view, expectUntouched };
}

describe('a shell surface whose chunk cannot be loaded', () => {
  let reload: ReturnType<typeof vi.fn>;
  let purge: ReturnType<typeof vi.fn>;
  const realLocation = window.location;

  /** The recovery found the app unreachable and is waiting for it to answer. */
  const waiting = () => waitFor(() => expect(vi.mocked(window.addEventListener).mock.calls.map(([type]) => type)).toContain('online'));
  /** Long enough for a further, unwanted attempt to show. */
  const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 50); }); });
  const comeBack = () => {
    net.reachable = true;
    window.dispatchEvent(new Event('online'));
  };

  beforeEach(() => {
    net.reachable = false;
    reported.mockClear();
    sessionStorage.clear();
    reload = vi.fn();
    purge = vi.fn(async () => []);
    Object.defineProperty(window, 'location', { configurable: true, value: { ...realLocation, reload } });
    vi.stubGlobal('caches', { keys: purge, delete: vi.fn() });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(window, 'addEventListener');
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
  });

  it('regression: offline, an optional surface shows nothing and the typed text stays; back online it appears without a reload', async () => {
    const { state, load, create } = chunk();
    const Extra = optionalSurface(create);
    const { container, expectUntouched } = renderPage(<Extra />);
    await waiting();
    expectUntouched();
    expect(container.children).toHaveLength(1);
    expect(reported).toHaveBeenCalledTimes(1);

    state.failure = null;
    comeBack();
    expect(await screen.findByText('the surface')).toBeTruthy();
    expectUntouched();
    expect(load).toHaveBeenCalledTimes(2);
    expect(reload).not.toHaveBeenCalled();
  });

  it('regression: a surface that failed, went away and is mounted again makes a fresh import', async () => {
    const { state, create } = chunk();
    const Extra = optionalSurface(create);
    const { unmount } = renderPage(<Extra />);
    await waiting();
    unmount();

    state.failure = null;
    net.reachable = true;
    render(<Extra />);
    expect(await screen.findByText('the surface')).toBeTruthy();
    expect(reload).not.toHaveBeenCalled();
  });

  it('regression: an optional surface of an older build raises the notice, never a purge or a reload, and does not loop', async () => {
    const notice = vi.fn();
    const off = onNewVersionNotice(notice);
    const { load, create } = chunk();
    const Extra = optionalSurface(create);
    const { expectUntouched } = renderPage(<Extra />);
    await waiting();
    notice.mockClear();

    // The deploy happened during the offline spell: the fresh import fails with the app reachable, and so does the one after.
    comeBack();
    await waitFor(() => expect(notice).toHaveBeenCalledTimes(1));
    await settle();
    expect(load).toHaveBeenCalledTimes(3);
    expect(notice).toHaveBeenCalledTimes(1);
    expect(reported).toHaveBeenCalledTimes(3);
    expect(purge).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expectUntouched();
    // The incident's one reload is still there for a surface that needs it.
    expect(chunkRecoveryAlreadyAttempted(chunkError())).toBe(false);

    // Mounted again in the same tab: tried again, but a notice the person may have dismissed is not put back.
    render(<Extra />);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(5));
    await settle();
    expect(load).toHaveBeenCalledTimes(5);
    expect(notice).toHaveBeenCalledTimes(1);
    off();
  });

  it('regression: one dropped request with the app reachable is tried again, with no notice and no reload', async () => {
    net.reachable = true;
    const notice = vi.fn();
    const off = onNewVersionNotice(notice);
    notice.mockClear();
    const { state, load, create } = chunk();
    load.mockImplementationOnce(async () => {
      state.failure = null;
      throw chunkError();
    });
    const Extra = optionalSurface(create);
    const { expectUntouched } = renderPage(<Extra />);
    expect(await screen.findByText('the surface')).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
    expect(notice).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expectUntouched();
    off();
  });

  it('regression: the policy boot of an older build purges once and reloads once, and shows nothing', async () => {
    net.reachable = true;
    const Boot = bootSurface(chunk().create);
    const { container, expectUntouched } = renderPage(<Boot />);
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    await settle();
    expect(purge).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(container.children).toHaveLength(1);
    expectUntouched();
  });

  it('regression: offline, the policy boot shows nothing, keeps the page, and is imported afresh once reachable', async () => {
    const { state, load, create } = chunk();
    const Boot = bootSurface(create);
    const { container, expectUntouched } = renderPage(<Boot />);
    await waiting();
    expect(container.children).toHaveLength(1);
    expectUntouched();

    state.failure = null;
    comeBack();
    expect(await screen.findByText('the surface')).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
    expect(reload).not.toHaveBeenCalled();
    expectUntouched();
  });

  it('regression: a required surface of an older build still purges and reloads', async () => {
    net.reachable = true;
    const Stage = requiredSurface(chunk().create);
    const { expectUntouched } = renderPage(<Stage />);
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(purge).toHaveBeenCalled();
    expect(reported).toHaveBeenCalledTimes(1);
    expectUntouched();
  });

  it('regression: an error that is not a chunk failure still reaches the generic boundary', async () => {
    const { state, create } = chunk();
    state.failure = new Error('a real bug');
    const Extra = optionalSurface(create);
    renderPage(<Extra />);
    expect(await screen.findByText('a real bug')).toBeTruthy();
    expect(screen.queryByLabelText('composer')).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });

  it('regression: a required surface says so in its own place, and recovers the same way', async () => {
    const { state, create } = chunk();
    const Stage = requiredSurface(create);
    const { expectUntouched } = renderPage(<Stage />);
    expect(await screen.findByText('chunkError.offlineBody')).toBeTruthy();
    expectUntouched();

    state.failure = null;
    comeBack();
    expect(await screen.findByText('the surface')).toBeTruthy();
    expectUntouched();
  });
});

describe('the first render of a surface', () => {
  it('regression: adds nothing to the server-rendered HTML, not even a Suspense marker', () => {
    const Footer = ({ label }: { label: string }) => <footer>{label}</footer>;
    const Wrapped = optionalSurface(() => Footer);
    expect(renderToString(<Wrapped label="Terms" />)).toBe(renderToString(<Footer label="Terms" />));
  });

  it('regression: hydration waits for it, so the policy boot runs before any effect of the shell', async () => {
    const order: string[] = [];
    function Shell() {
      useEffect(() => { order.push('shell effect'); }, []);
      return <main>shell</main>;
    }
    let arrive: () => void = () => undefined;
    const arrived = new Promise<void>((done) => { arrive = done; });
    // `dynamic()` with server rendering on: a bare `React.lazy`. The boot runs when its module is evaluated.
    const Boot = bootSurface(() => lazy(async () => {
      await arrived;
      order.push('boot');
      return { default: () => null };
    }));
    const container = document.body.appendChild(document.createElement('div'));
    // The boot has no markup, so the shell's is the whole document.
    container.innerHTML = renderToString(<Shell />);
    render(<><Boot /><Shell /></>, { container, hydrate: true });
    expect(order).toEqual([]);

    await act(async () => { arrive(); });
    await waitFor(() => expect(order).toEqual(['boot', 'shell effect']));
    cleanup();
    container.remove();
  });
});

describe('every code-split surface in the root closure declares how it fails', () => {
  const src = resolve(__dirname, '..');
  const { files } = JSON.parse(readFileSync(resolve(src, '../scripts/.root-closure-baseline.json'), 'utf8')) as { files: string[] };
  const read = (file: string) => readFileSync(resolve(src, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const sources = files.filter((file) => /\.tsx?$/.test(file)).map((file) => ({ file, code: read(file) }));

  /** What the person came for: it may not vanish silently. Everything else is an extra. */
  const REQUIRED = [
    'AiImpactLens', 'AllocationLens', 'AutonomyLens', 'BenchmarkingLens', 'BottleneckLens', 'CanvasStage', 'CostEfficiencyLens',
    'CostEfficiencySummary', 'CrossTeamBenchmarkLens', 'DelayTaxonomyLens', 'DeliveryLens', 'DoraLens', 'EngineeringLens',
    'FinanceLens', 'FinopsLens', 'ForecastPanel', 'FunnelLens', 'GuestBrainPanel', 'KanbanRosterCard', 'LazyLegalDocPreview',
    'LlmUsageLens', 'RdReconciliationLens', 'RecommendationsLens', 'RouteMarketing', 'SpaceLens', 'WholeWorldPage',
  ];
  /** Shows nothing and may still reload the page: only what the app cannot work without. Nothing else belongs here. */
  const BOOT = ['PlatformPolicyBoot'];

  it('regression: no `dynamic()` or `lazy()` in the root closure can take the page down', () => {
    const named: Record<string, string[]> = { optional: [], required: [], boot: [] };
    for (const { file, code } of sources) {
      const splits = code.match(/\b(?:dynamic|lazy)(?:<[^(]*>)?\(/g) ?? [];
      const declared = [...code.matchAll(/const (\w+) = (optional|required|boot)Surface\(\s*\(\) =>\s*dynamic\(/g)];
      expect(declared.length, `${file}: wrap each code-split surface in optionalSurface or requiredSurface`).toBe(splits.length);
      for (const [, name, kind] of declared) named[kind].push(name);
    }
    expect(named.required.sort()).toEqual(REQUIRED);
    expect(named.boot).toEqual(BOOT);
  });
});

describe('every code-split part of the chat and the canvas declares how it fails', () => {
  /** The files whose parts have no nearer boundary, and how many each splits off. */
  const PARTS: Record<string, number> = {
    'creation-canvas/canvasLazyPanels.ts': 13,
    'creation-canvas/CanvasInsightsSurface.tsx': 1,
    'creation-canvas/bodies/LazyDiagramBody.ts': 1,
    'creation-canvas/bodies/adapters.tsx': 1,
    'creation-canvas/world3d/LazyWorldViewport.tsx': 1,
    'brain/panel/BrainConversation.tsx': 1,
    'DiagramFences.tsx': 2,
    'MermaidDiagram.tsx': 1,
    'drawing/LazyMarkdownDrawing.tsx': 1,
    'insights/widgets/askWidget.tsx': 1,
    'surfaces/appSurfaces.tsx': 1,
    'pm/DependencyGraph.tsx': 1,
    'insights/ValueStreamGraph.tsx': 1,
    'insights/FinanceLens.tsx': 1,
    'tools/ToolResultView.tsx': 1,
    'AgentHostSlideOutPanel.tsx': 1,
  };
  const code = (file: string) => readFileSync(resolve(__dirname, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('regression: no part of the chat or the canvas can take the whole of it down', () => {
    for (const [file, parts] of Object.entries(PARTS)) {
      const source = code(file);
      const splits = source.match(/\b(?:dynamic|lazy)(?:<[^(]*>)?\(/g) ?? [];
      const declared = source.match(/const \w+ = (?:optional|required)Surface\(\s*\(\) =>\s*dynamic\(/g) ?? [];
      expect([file, splits.length, declared.length]).toEqual([file, parts, parts]);
    }
    expect(code('DocumentMarkdown.tsx')).not.toMatch(/\b(?:dynamic|lazy)\(/);
  });
});
