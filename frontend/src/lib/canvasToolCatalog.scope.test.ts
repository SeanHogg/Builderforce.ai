import { expect, it, vi } from 'vitest';
import { loadCanvasToolCatalog } from './canvasToolCatalog';

const session = vi.hoisted(() => ({ token: 'first', list: vi.fn(), adapt: vi.fn((_entries: unknown[]) => []) }));
vi.mock('@/lib/brain/runtime', () => ({ brainConfig: { transport: { getToken: () => session.token, baseUrl: 'https://example.invalid' } } }));
vi.mock('@/lib/brain/guestRuntime', () => ({ guestBrainConfig: {} }));
vi.mock('@/lib/localFirst/webInferenceMode', () => ({ webPlatformMode: () => 'cloud' }));
vi.mock('@/lib/guestResearchActions', () => ({ GUEST_RESEARCH_ACTIONS: [] }));
vi.mock('@/lib/guestCareerActions', () => ({ loadGuestCareerActions: async () => [] }));
vi.mock('@/lib/reportError', () => ({ recordedFailure: () => () => undefined }));
vi.mock('@/lib/runTarget/runtimeTools/runtimeToolRoute', () => ({ localRuntimeToolRouter: {}, webPlatformWireToolName: () => undefined }));
vi.mock('@seanhogg/builderforce-brain-embedded', () => ({ fetchMcpToolEntries: session.list, mcpActionsFrom: session.adapt }));

it('shares only catalog data within a session, retries failures and discards late results after a switch', async () => {
  const read = () => loadCanvasToolCatalog('server', []);
  const first = [{ name: 'first' }];
  session.list.mockResolvedValue(first);
  await Promise.all([read(), read()]);
  await read();
  expect(session.list).toHaveBeenCalledTimes(1);
  expect(session.adapt).toHaveBeenCalledTimes(3);
  session.token = 'second';
  session.list.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([{ name: 'second' }]);
  await read();
  await read();
  expect(session.list).toHaveBeenCalledTimes(3);
  expect(session.adapt.mock.calls.at(-1)?.[0]).toEqual([{ name: 'second' }]);
  session.token = 'different';
  const late = read();
  session.token = 'third';
  await late;
  expect(session.list).toHaveBeenCalledTimes(4);
  expect(session.adapt.mock.calls.at(-1)?.[0]).toEqual([]);
});
