import {
  ToolRegistry, createRepoCapabilities, listFilesTool, memoryWorkspaceFs, readFileTool, searchCodeTool,
  type CapabilityProvider,
} from '@builderforce/agent-tools';
import type { BrainRunRequest } from './runTypes';

const readers = new ToolRegistry([listFilesTool, readFileTool, searchCodeTool]);

/** Mount only the files handed to this run. Never replace an existing host's workspace or its policy. */
export function withAttachedWorkspace(request: BrainRunRequest): BrainRunRequest {
  const { workspaceFiles, tools = [], runTool } = request;
  if (!workspaceFiles || tools.some(tool => readers.has(tool.function.name))) return request;
  const { repoRead } = createRepoCapabilities(memoryWorkspaceFs(new Map(workspaceFiles)));
  const caps: CapabilityProvider = { capabilities: new Set(['repo.read', 'repo.search']), repoRead };
  return {
    ...request,
    tools: [...tools, ...readers.schemasFor(caps)],
    runTool: async (name, args, signal) => {
      if (!readers.has(name)) {
        if (runTool) return runTool(name, args, signal);
        return { ok: false, error: 'Unavailable tool: ' + name };
      }
      signal?.throwIfAborted();
      const result = await readers.dispatch(name, args as Record<string, unknown>, { caps, ...(signal ? { signal } : {}) });
      return result.data;
    },
  };
}
