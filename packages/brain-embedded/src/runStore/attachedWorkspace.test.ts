import { expect, it } from 'vitest';
import { withAttachedWorkspace } from './attachedWorkspace';
import type { BrainRunRequest } from './runTypes';

it('regression: uses an isolated, read-only copy and preserves existing host dispatch', async () => {
  const workspaceFiles = new Map([['one.txt', 'original']]);
  const request = withAttachedWorkspace({ workspaceFiles } as BrainRunRequest);
  workspaceFiles.clear();
  expect(request.tools?.map(t => t.function.name).sort()).toEqual(['list_files', 'read_file', 'search_code']);
  expect(JSON.stringify(await request.runTool!('read_file', { path: 'one.txt' }))).toContain('original');
  expect(JSON.stringify(await request.runTool!('search_code', { query: 'original' }))).toContain('one.txt');
  expect(await request.runTool!('write_file', {})).toMatchObject({ ok: false });
  expect(withAttachedWorkspace(request)).toBe(request);
  const controller = new AbortController();
  controller.abort();
  await expect(request.runTool!('list_files', {}, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
});
