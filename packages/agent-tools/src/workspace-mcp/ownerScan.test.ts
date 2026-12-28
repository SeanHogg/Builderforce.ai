import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { withInProcessMcp } from '@seanhogg/builderforce-mcp/server';
import { createWorkspaceMcpServer, createWorkspaceMcpTools } from './index.js';

it('reads the full translation catalog inside MCP without expanding the requested source scope', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mcp-translation-'));
  const component = 'frontend/src/Link.tsx';
  const catalog = 'frontend/src/i18n/messages/en.json';
  try {
    await mkdir(dirname(join(root, catalog)), { recursive: true });
    await writeFile(join(root, catalog), JSON.stringify({ padding: 'x'.repeat(2_200_000), open: 'Open' }));
    await writeFile(join(root, component), "const t = useTranslations(); t('open'); t('close');");
    const server = createWorkspaceMcpServer(createWorkspaceMcpTools(() => ({
      root, caps: {
        capabilities: new Set(['repo.read']),
        repoRead: { listFiles: async () => ({ ok: true, paths: [component, catalog] }), readFile: vi.fn(), searchCode: vi.fn() },
      },
    })));
    await withInProcessMcp(server, async client => {
      const scan = await client.callTool({ name: 'workspace__scan', arguments: { paths: [component], rules: ['check:i18n-keys'] } });
      expect(scan.structuredContent).toMatchObject({
        ok: true, total: 1, findings: [{ file: component, ruleId: 'check:i18n-keys', message: 'Missing translation close' }],
      });
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60_000);
