import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrainAction } from '@seanhogg/builderforce-brain-embedded';

const mocks = vi.hoisted(() => ({
  fetchMcpToolEntries: vi.fn(),
  mcpActionsFrom: vi.fn(),
  webInferenceModeNow: vi.fn(() => 'cloud'),
  loadGuestCareerActions: vi.fn(),
  recorded: vi.fn(),
  recordedFailure: vi.fn(),
}));

vi.mock('@/lib/reportError', () => ({ recordedFailure: (what: string, fallback: unknown) => { mocks.recordedFailure(what, fallback); return mocks.recorded; } }));

vi.mock('@seanhogg/builderforce-brain-embedded', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@seanhogg/builderforce-brain-embedded')>()),
  fetchMcpToolEntries: mocks.fetchMcpToolEntries,
  mcpActionsFrom: mocks.mcpActionsFrom,
}));
vi.mock('@/lib/brain/runtime', () => ({ brainConfig: { transport: 'server-transport' } }));
vi.mock('@/lib/brain/guestRuntime', () => ({ guestBrainConfig: { transport: 'guest-transport' } }));
vi.mock('@/lib/localFirst/webInferenceMode', () => ({ webInferenceModeNow: mocks.webInferenceModeNow }));
vi.mock('@/lib/guestResearchActions', () => ({ GUEST_RESEARCH_ACTIONS: [{ name: 'research_web' }] }));
vi.mock('@/lib/guestCareerActions', () => ({ loadGuestCareerActions: mocks.loadGuestCareerActions }));
vi.mock('@/lib/runTarget/runtimeTools/runtimeToolRoute', () => ({ localRuntimeToolRouter: {}, webPlatformWireToolName: () => undefined }));

import { loadCanvasToolCatalog } from './canvasToolCatalog';

const canvasAction = { name: 'canvas_add' } as unknown as BrainAction;
const names = (actions: readonly BrainAction[]) => actions.map((action) => action.name);

beforeEach(() => {
  mocks.fetchMcpToolEntries.mockReset();
  mocks.mcpActionsFrom.mockReset();
  mocks.webInferenceModeNow.mockReset();
  mocks.webInferenceModeNow.mockReturnValue('cloud');
  mocks.loadGuestCareerActions.mockReset();
  mocks.loadGuestCareerActions.mockResolvedValue([{ name: 'career_match' }]);
});

describe('loadCanvasToolCatalog', () => {
  it('a signed-in board lists its canvas actions then the tenant MCP actions, with their wire names', async () => {
    mocks.fetchMcpToolEntries.mockResolvedValue([]);
    mocks.mcpActionsFrom.mockReturnValue([{ name: 'mcp_a', wireName: 'provider__a' }, { name: 'mcp_b' }]);
    const catalog = await loadCanvasToolCatalog('server', [canvasAction]);
    expect(names(catalog.actions)).toEqual(['canvas_add', 'mcp_a', 'mcp_b']);
    expect(catalog.wireToolNames).toEqual([{ name: 'mcp_a', wireName: 'provider__a' }]);
    expect(mocks.fetchMcpToolEntries).toHaveBeenCalledWith('server-transport');
  });

  it('regression: an MCP catalog that is down leaves the canvas actions (the board stays useful)', async () => {
    mocks.fetchMcpToolEntries.mockRejectedValue(new Error('mcp down'));
    const catalog = await loadCanvasToolCatalog('server', [canvasAction]);
    expect(names(catalog.actions)).toEqual(['canvas_add']);
    expect(catalog.wireToolNames).toEqual([]);
  });

  it('regression: a down MCP catalog is REPORTED with its reason, not swallowed', async () => {
    const failure = new Error('mcp down');
    mocks.fetchMcpToolEntries.mockRejectedValue(failure);
    mocks.recorded.mockReset();
    await loadCanvasToolCatalog('server', [canvasAction]);
    expect(mocks.recorded).toHaveBeenCalledWith(failure);
  });

  it('a guest board has the research and career packs and never asks for the MCP catalog', async () => {
    const catalog = await loadCanvasToolCatalog('local', [canvasAction]);
    expect(names(catalog.actions)).toEqual(['canvas_add', 'research_web', 'career_match']);
    expect(mocks.fetchMcpToolEntries).not.toHaveBeenCalled();
    expect(catalog.wireToolNames).toEqual([]);
  });

  it('regression: Local-only inference skips the career pack (its catalogue is a platform read)', async () => {
    mocks.webInferenceModeNow.mockReturnValue('local-only');
    const catalog = await loadCanvasToolCatalog('local', [canvasAction]);
    expect(names(catalog.actions)).toEqual(['canvas_add', 'research_web']);
    expect(mocks.loadGuestCareerActions).not.toHaveBeenCalled();
  });

  it('a signed-in board never carries the guest packs', async () => {
    mocks.fetchMcpToolEntries.mockResolvedValue([]);
    mocks.mcpActionsFrom.mockReturnValue([]);
    const catalog = await loadCanvasToolCatalog('server', []);
    expect(catalog.actions).toEqual([]);
    expect(mocks.loadGuestCareerActions).not.toHaveBeenCalled();
  });
});
