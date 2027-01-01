import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useWorldPrewarm } from './useWorldPrewarm';

const page = vi.hoisted(() => ({
  mode: 'hybrid', cached: vi.fn(), probe: vi.fn(), prewarm: vi.fn(),
  preference: 'device', scope: 'tenant-1/project-7', changed: vi.fn(),
}));
vi.mock('@/lib/localFirst/webInferenceMode', () => ({ readStoredInferenceMode: () => page.mode }));
vi.mock('@/lib/localFirst/worldFreeConsent', () => ({
  worldConsentScope: (projectId: number) => projectId === 7 ? page.scope : null,
  worldAutoPreference: () => page.preference,
  subscribeWorldAuto: (listener: () => void) => {
    page.changed.mockImplementation(listener);
    return () => page.changed.mockReset();
  },
}));
vi.mock('@/lib/brain/localFirst', () => ({
  browserPackCached: page.cached,
  browserPageEngines: () => ({ probe: page.probe, prewarm: page.prewarm }),
}));
const ref = 'local/bfi/bonsai-1.7b-q1_0';
const ready = { reachable: true, models: [{ ref, state: 'ready' }] };
let now = Date.now();
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now += 120_000);
  vi.resetAllMocks();
  page.mode = 'hybrid';
  page.preference = 'device';
  page.scope = 'tenant-1/project-7';
  page.cached.mockResolvedValue(true);
  page.probe.mockResolvedValue([ready]);
  page.prewarm.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function Composer({ enabled = true, projectId = null }: { enabled?: boolean; projectId?: number | null }) {
  return <div onFocusCapture={useWorldPrewarm(enabled, projectId)}><button>Options</button><textarea /></div>;
}
async function dwell() {
  await vi.advanceTimersByTimeAsync(200);
  await vi.dynamicImportSettled();
}

function mockIdle() {
  const request = vi.fn((callback: () => void) => window.setTimeout(callback, 1));
  const cancel = vi.fn((handle: number) => window.clearTimeout(handle));
  vi.stubGlobal('requestIdleCallback', request);
  vi.stubGlobal('cancelIdleCallback', cancel);
  return { request, cancel };
}

it('regression: a saved This device project starts while idle and focus reuses its work', async () => {
  const { request } = mockIdle();
  const view = render(<Composer projectId={7} />);
  expect(request).toHaveBeenCalledTimes(1);
  expect(page.cached).not.toHaveBeenCalled();
  await dwell();
  expect(page.prewarm).toHaveBeenCalledWith(ref, undefined, { primeGpu: true });
  view.getByRole('textbox').focus();
  await dwell();
  expect(page.probe).toHaveBeenCalledTimes(1);
  expect(page.prewarm).toHaveBeenCalledTimes(1);
});

it('regression: idle is skipped for unsaved, disabled, Free, Specific, hidden or data-saving sessions', async () => {
  const { request } = mockIdle();
  render(<Composer />);
  render(<Composer projectId={7} enabled={false} />);
  render(<Composer projectId={8} />);
  page.preference = 'free';
  render(<Composer projectId={7} />);
  page.preference = 'device';
  page.mode = 'specific';
  render(<Composer projectId={7} />);
  page.mode = 'hybrid';
  const visibility = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  render(<Composer projectId={7} />);
  visibility.mockRestore();
  vi.stubGlobal('navigator', { ...navigator, connection: { saveData: true } });
  render(<Composer projectId={7} />);
  await dwell();
  expect(request).not.toHaveBeenCalled();
  expect(page.cached).not.toHaveBeenCalled();
});

it('regression: focus cancels pending idle work and retains the normal dwell', async () => {
  const { cancel } = mockIdle();
  render(<Composer projectId={7} />).getByRole('textbox').focus();
  expect(cancel).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(50);
  expect(page.cached).not.toHaveBeenCalled();
  await dwell();
  expect(page.prewarm).toHaveBeenCalledTimes(1);
});

it('regression: unmount, a mode change and starting a run cancel scheduled idle work', async () => {
  const { cancel } = mockIdle();
  render(<Composer projectId={7} />).unmount();
  const view = render(<Composer projectId={7} />);
  view.rerender(<Composer projectId={7} enabled={false} />);
  view.rerender(<Composer projectId={7} />);
  render(<Composer projectId={7} />);
  page.mode = 'specific';
  page.changed();
  await dwell();
  expect(cancel).toHaveBeenCalledTimes(3);
  expect(page.cached).not.toHaveBeenCalled();
});

it.each(['scope', 'preference'] as const)('regression: idle checks %s again after probing', async key => {
  mockIdle();
  page.probe.mockImplementationOnce(async () => {
    page[key] = 'changed';
    return [ready];
  });
  render(<Composer projectId={7} />);
  await dwell();
  expect(page.probe).toHaveBeenCalledTimes(1);
  expect(page.prewarm).not.toHaveBeenCalled();
});

it('regression: Auto prewarms a sole cached default once, without waiting on the worker', async () => {
  const view = render(<Composer />);
  const prompt = view.getByRole('textbox');
  let finish!: () => void;
  page.prewarm.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
  prompt.focus();
  expect(page.cached).not.toHaveBeenCalled();
  await dwell();
  expect(page.prewarm).toHaveBeenCalledWith(ref, undefined, { primeGpu: true });
  prompt.blur();
  prompt.focus();
  await dwell();
  finish();
  await Promise.resolve();
  prompt.blur();
  prompt.focus();
  await dwell();
  expect(page.prewarm).toHaveBeenCalledTimes(1);
  expect(page.probe).toHaveBeenCalledTimes(1);
});

it('regression: no work on controls, brief focus, running or pinned turns, or Specific mode', async () => {
  const view = render(<Composer />);
  const prompt = view.getByRole('textbox');
  view.getByRole('button').focus();
  await dwell();
  prompt.focus();
  prompt.blur();
  await dwell();
  prompt.focus();
  view.rerender(<Composer enabled={false} />);
  await dwell();
  prompt.blur();
  prompt.focus();
  await dwell();
  view.rerender(<Composer />);
  page.mode = 'specific';
  prompt.blur();
  prompt.focus();
  await dwell();
  expect(page.cached).not.toHaveBeenCalled();
});

it('regression: an absent pack never starts an engine, competing models are left alone', async () => {
  const prompt = render(<Composer />).getByRole('textbox');
  page.cached.mockResolvedValueOnce(false);
  prompt.focus();
  await dwell();
  expect(page.probe).not.toHaveBeenCalled();
  page.probe.mockResolvedValueOnce([ready, { ...ready, models: [{ ref: 'local/bfi/other', state: 'ready' }] }]);
  prompt.blur();
  prompt.focus();
  await dwell();
  expect(page.probe).toHaveBeenCalledTimes(1);
  expect(page.prewarm).not.toHaveBeenCalled();
});

it('regression: submission while probing cancels the pending warmup', async () => {
  let finish!: () => void;
  page.probe.mockReturnValue(new Promise(resolve => { finish = () => resolve([ready]); }));
  const view = render(<Composer />);
  view.getByRole('textbox').focus();
  await dwell();
  expect(page.probe).toHaveBeenCalledTimes(1);
  view.rerender(<Composer enabled={false} />);
  finish();
  await dwell();
  expect(page.prewarm).not.toHaveBeenCalled();
});

it('regression: local worker failure is isolated from typing and has a retry cooldown', async () => {
  page.prewarm.mockRejectedValueOnce(new Error('busy'));
  const prompt = render(<Composer />).getByRole('textbox');
  prompt.focus();
  await dwell();
  fireEvent.change(prompt, { target: { value: 'still composing' } });
  prompt.blur();
  prompt.focus();
  await dwell();
  expect(page.prewarm).toHaveBeenCalledTimes(1);
  expect((prompt as HTMLTextAreaElement).value).toBe('still composing');
});
