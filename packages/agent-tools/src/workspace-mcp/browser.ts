import { advertiseName, normalizeInputSchema } from '@seanhogg/builderforce-mcp';
import {
  ADD_TASK_TOOL, classifyAction, createBrowserTools, createRovrToolRegistry,
  type BrowserToolDeps, type SafetyContext, type SafetyReason,
} from '../browser/index.js';
import type { WorkspaceMcpTool } from './index.js';

export interface BrowserMcpHost {
  deps: BrowserToolDeps;
  safety(): SafetyContext;
  approve(name: string, args: Record<string, unknown>, reasons: SafetyReason[]): Promise<boolean>;
}

/** Browser access is opt-in and scoped to one host session. Every MCP call, including
 * tab enumeration, needs host permission. Local chat tasks stay on their own surface. */
export function createBrowserMcpTools(host: BrowserMcpHost): WorkspaceMcpTool[] {
  const tools = createBrowserTools(host.deps).filter(tool => tool.name !== ADD_TASK_TOOL);
  const registry = createRovrToolRegistry(tools);
  return tools.map(({ name, schema }) => ({
    name: advertiseName('workspace', name),
    description: schema.function.description,
    inputSchema: normalizeInputSchema(schema.function.parameters),
    effect: 'external',
    surfaces: ['workspace'],
    async approveWrite(args) {
      const tab = host.deps.working.current();
      const reasons = classifyAction(name, args, host.safety());
      if (!await host.approve(name, args, reasons)) return false;
      const current = host.deps.working.current();
      return current?.id === tab?.id && current?.url === tab?.url
        && classifyAction(name, args, host.safety()).every(reason => reasons.includes(reason));
    },
    run: args => registry.run(name, args),
  }));
}
