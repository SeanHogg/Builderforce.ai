import { describe, expect, it } from 'vitest';
import { agentReplyToolset } from './agentReplyPrompt';
import { listBuiltinTools } from '../llm/builtinMcpService';
import { mayRunBuiltinTool } from '../llm/builtinToolAuthority';
import { TenantRole } from '../../domain/shared/types';

const mutating = (toolset: ReturnType<typeof agentReplyToolset>) =>
  [...toolset.nameToTool.values()].filter((id) => listBuiltinTools().find((t) => t.tool === id)?.mutates === true);

describe('agentReplyToolset role filter', () => {
  it('regression: a viewer or role-less reply is shown no mutating tool its dispatch would refuse', () => {
    for (const role of [TenantRole.VIEWER, null, undefined]) {
      for (const id of mutating(agentReplyToolset(role))) {
        expect(mayRunBuiltinTool(id, true, role)).toBe(true);
      }
    }
    expect(mutating(agentReplyToolset(null))).toEqual([]);
  });

  it('regression: one with no runtime behind it is not offered handing work to its own runtime, and keeps the rest', () => {
    const idsOf = (toolset: ReturnType<typeof agentReplyToolset>) => [...toolset.nameToTool.values()];
    const all = idsOf(agentReplyToolset(TenantRole.DEVELOPER));
    expect(all).toContain('chats.execute_as_agent');
    expect(idsOf(agentReplyToolset(TenantRole.DEVELOPER, false))).toEqual(all.filter((id) => id !== 'chats.execute_as_agent'));
  });

  it('keeps the whole curated toolset for a developer, and ask_user for everyone', () => {
    const dev = agentReplyToolset(TenantRole.DEVELOPER);
    const viewer = agentReplyToolset(TenantRole.VIEWER);
    expect(dev.nameToTool.size).toBeGreaterThan(viewer.nameToTool.size);
    expect(dev.tools.length - dev.nameToTool.size).toBe(viewer.tools.length - viewer.nameToTool.size);
  });
});
