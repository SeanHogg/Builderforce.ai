import { relative, isAbsolute } from 'node:path';
import { realpathSync } from 'node:fs';
import { sharedSymbolIndex } from '../node-symbols.js';
import { nodeWorkspaceFs } from '../node-workspace.js';
import { createRepoCapabilities } from '../workspace.js';
import { createWorkspaceMcpServer, createWorkspaceMcpTools } from './index.js';

export function localTools(directory: string) {
  const root = realpathSync(directory);
  const { repoRead } = createRepoCapabilities(nodeWorkspaceFs(root));
  const caps = {
    repoRead, symbols: sharedSymbolIndex(root),
    capabilities: new Set(['repo.read', 'repo.search', 'repo.symbols', 'source.compare'] as const),
  };
  const tools = createWorkspaceMcpTools(requested => {
    if (requested && (!isAbsolute(requested) || relative(root, requested) !== ''))
      throw new Error('This server is restricted to the launch workspace');
    return { root, caps };
  }, { capabilities: caps.capabilities });
  return { tools, caps };
}

export async function serveLocal(root: string) {
  const { serveStdioMcp } = await import('@seanhogg/builderforce-mcp/stdio');
  return serveStdioMcp(createWorkspaceMcpServer(localTools(root).tools));
}
