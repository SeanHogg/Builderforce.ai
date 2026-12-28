import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { withInProcessMcp } from '@seanhogg/builderforce-mcp/server';
import { createWorkspaceMcpServer, createWorkspaceMcpTools } from './index.js';

it('analyzes bounded workspace profiles through read-only MCP and rejects invalid paths', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mcp-profile-'));
  try {
    const frame = { functionName: 'run', url: 'file:///private/packages/app/run.js', lineNumber: 5 };
    const data = { nodes: [{ id: 1, callFrame: frame }], samples: [1], padding: ' '.repeat(1_100_000) };
    await writeFile(join(root, 'run.cpuprofile'), JSON.stringify(data));
    const server = createWorkspaceMcpServer(createWorkspaceMcpTools(() => ({
      root, caps: {
        capabilities: new Set(['repo.read']),
        repoRead: { listFiles: vi.fn(), readFile: vi.fn(), searchCode: vi.fn() },
      },
    })));
    await withInProcessMcp(server, async client => {
      const name = 'workspace__analyze_cpu_profile';
      const result = await client.callTool({ name, arguments: { profile: 'run.cpuprofile' } });
      expect(result.structuredContent).toMatchObject({
        ok: true, totalSamples: 1, hotspots: [{ function: 'run', module: 'packages/app/run.js' }],
      });
      for (const profile of ['../run.cpuprofile', '/run.cpuprofile', 'run.js']) {
        const denied = await client.callTool({ name, arguments: { profile } });
        expect(denied.structuredContent).toMatchObject({ ok: false });
      }
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60_000);
