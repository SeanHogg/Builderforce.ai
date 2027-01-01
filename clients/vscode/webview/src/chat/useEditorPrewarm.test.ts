import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { editorPrewarm, editorWarmSelection } from './useEditorPrewarm';

const page = vi.hoisted(() => ({
  request: vi.fn(), probe: vi.fn(), prewarm: vi.fn(), engines: vi.fn(),
}));
vi.mock('../bridge/vscodeBridge', () => ({ request: page.request }));
vi.mock('../engines/pageEngines', () => ({ webviewPageEngines: page.engines }));

const ref = 'local/bfi/bonsai-1.7b-q1_0';
const ready = { reachable: true, models: [{ ref, state: 'ready' }] };
const active = () => true;
let now = Date.now();
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now += 120_000);
  vi.stubGlobal('navigator', { gpu: {} });
  vi.resetAllMocks();
  page.request.mockImplementation(async type => type === 'modelFile.prewarm' ? false : 'ready');
  page.engines.mockReturnValue({ probe: page.probe, prewarm: page.prewarm });
  page.probe.mockResolvedValue([ready]);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('regression: respects first-run mode, Specific, BYO and non-Bonsai model selections', () => {
  const init = { signedIn: true, inferenceModeChosen: true, inferenceMode: 'hybrid' as const };
  const auto = { mode: 'auto' as const };
  expect(editorWarmSelection(init, auto)).toBe('auto');
  expect(editorWarmSelection({ ...init, inferenceModeChosen: false }, auto)).toBeNull();
  expect(editorWarmSelection({ ...init, inferenceMode: 'specific' }, auto)).toBeNull();
  expect(editorWarmSelection(init, { mode: 'byo_pool' })).toBeNull();
  expect(editorWarmSelection(init, { mode: 'model', model: 'paid/model' })).toBeNull();
  expect(editorWarmSelection({ ...init, inferenceMode: 'specific' }, { mode: 'model', model: ref })).toBe('pinned');
  expect(editorWarmSelection({ ...init, inferenceMode: 'local-only' }, auto)).toBe('auto');
});

it('regression: native, denied or unrecognized host responses never start a second worker', async () => {
  page.request.mockResolvedValueOnce(true).mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('offline'));
  for (let i = 0; i < 3; i++) await editorPrewarm.prepare(active);
  expect(page.request.mock.calls).toEqual(Array(3).fill(['modelFile.prewarm', {}]));
  expect(page.engines).not.toHaveBeenCalled();
});

it('regression: the host gets first refusal even on a CPU-only editor, cache misses never download', async () => {
  vi.stubGlobal('navigator', {});
  await editorPrewarm.prepare(active);
  vi.stubGlobal('navigator', { gpu: {} });
  page.request.mockResolvedValueOnce(false).mockResolvedValueOnce('absent');
  await editorPrewarm.prepare(active);
  expect(page.request.mock.calls).toEqual([
    ['modelFile.prewarm', {}], ['modelFile.prewarm', {}], ['modelFile.status', { ref }],
  ]);
  expect(page.engines).not.toHaveBeenCalled();
});

it('regression: Auto skips an ambiguous GPU fit but a matching explicit pin may load once', async () => {
  page.probe.mockResolvedValue([ready, { ...ready, models: [{ ref: 'local/bfi/other' }] }]);
  await editorPrewarm.prepare(active);
  expect(page.prewarm).not.toHaveBeenCalled();
  await editorPrewarm.prepare(active, true);
  await editorPrewarm.prepare(active, true);
  expect(page.prewarm).toHaveBeenCalledTimes(1);
  expect(page.prewarm).toHaveBeenCalledWith(ref, undefined, { primeGpu: true });
});

it('regression: intent must survive the dwell and remain valid through the host reply', async () => {
  const target = {} as HTMLElement;
  vi.stubGlobal('document', { hidden: false, activeElement: target });
  vi.stubGlobal('window', { setTimeout, clearTimeout });
  editorPrewarm.focus(target, active)();
  await vi.advanceTimersByTimeAsync(200);
  expect(page.request).not.toHaveBeenCalled();
  let focused = true;
  page.request.mockImplementationOnce(async () => { focused = false; return false; });
  editorPrewarm.focus(target, () => focused);
  await vi.advanceTimersByTimeAsync(200);
  expect(page.request).toHaveBeenCalledTimes(1);
  expect(page.engines).not.toHaveBeenCalled();
});
