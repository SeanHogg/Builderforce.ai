import { expect, it, vi } from 'vitest';
import { withInProcessMcp } from '@seanhogg/builderforce-mcp/server';
import { createElementCache, createWorkingTab } from '../browser/index.js';
import { createBrowserMcpTools, createWorkspaceMcpServer } from './index.js';

it('requires explicit approval on the same working tab for external calls', async () => {
  const working = createWorkingTab();
  const listTabs = vi.fn(async () => []);
  const approve = vi.fn(async () => false);
  const tools = createBrowserMcpTools({
    deps: {
      working, chatId: 1, cache: createElementCache(), ledger: { record: vi.fn() }, addTask: vi.fn(),
      tabs: { listTabs, activate: vi.fn(), send: vi.fn(), navigate: vi.fn(), getTab: vi.fn(), screenshot: vi.fn() },
    },
    safety: () => ({ url: null, allowedOrigins: new Set(), factsFor: () => undefined }),
    approve,
  });
  expect(tools).toHaveLength(10);
  expect(tools.every(tool => tool.effect === 'external')).toBe(true);
  await withInProcessMcp(createWorkspaceMcpServer(tools), async client => {
    const call = () => client.callTool({ name: 'workspace__browser_list_tabs', arguments: {} });
    expect((await call()).isError).toBe(true);
    approve.mockImplementationOnce(async () => {
      working.set({ id: 1, url: 'https://example.org/' });
      return true;
    });
    expect((await call()).isError).toBe(true);
    expect(listTabs).not.toHaveBeenCalled();
    approve.mockResolvedValue(true);
    expect((await call()).structuredContent).toMatchObject({ ok: true, count: 0 });
    expect(listTabs).toHaveBeenCalledOnce();
  });
});
