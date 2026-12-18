import { describe, expect, it } from 'vitest';
import { roleFilterBuiltinTools } from './mcpGateway';
import { mayRunBuiltinTool } from './builtinToolAuthority';
import { TenantRole } from '../../domain/shared/types';

/** The advertisement half of the tool-path role gate: a sub-developer caller is never
 *  SHOWN a mutating tool its run could only 403 on (the failure that sent VS Code
 *  chats into tasks.create/projects.create retry loops). The dispatch-time gate in
 *  `builtinToolAuthority` stays the enforcement. */
describe('roleFilterBuiltinTools — the advertised catalog honours the caller role', () => {
  const tools = [
    { tool: 'tasks.list', mutates: false },
    { tool: 'tasks.create', mutates: true },
    { tool: 'projects.create', mutates: true },
    { tool: 'tickets.from_delta', mutates: true },
    { tool: 'brain.create', mutates: true },
  ];

  it('hides workspace writes from a contributor and a viewer, keeping their own-chat writes and work-delta recording', () => {
    for (const role of [TenantRole.CONTRIBUTOR, TenantRole.VIEWER]) {
      const ids = roleFilterBuiltinTools(role, tools).map((t) => t.tool);
      expect(ids).toEqual(['tasks.list', 'tickets.from_delta', 'brain.create']);
    }
  });

  it('shows developer and above the whole catalog', () => {
    for (const role of [TenantRole.DEVELOPER, TenantRole.MANAGER, TenantRole.OWNER]) {
      expect(roleFilterBuiltinTools(role, tools)).toHaveLength(tools.length);
    }
  });

  it('offers a role-less (machine/agent) caller only the read-only tools', () => {
    expect(roleFilterBuiltinTools(null, tools).map((t) => t.tool)).toEqual(['tasks.list']);
    expect(roleFilterBuiltinTools(undefined, tools).map((t) => t.tool)).toEqual(['tasks.list']);
  });

  it('regression: the role-less list is exactly what the dispatch predicate admits (one predicate for list and dispatch)', () => {
    for (const role of [null, undefined]) {
      const listed = roleFilterBuiltinTools(role, tools).map((t) => t.tool);
      const dispatchable = tools.filter((t) => mayRunBuiltinTool(t.tool, t.mutates === true, role)).map((t) => t.tool);
      expect(listed).toEqual(dispatchable);
    }
  });

  it('regression: a role-less caller is never advertised a mutating tool the dispatcher would refuse', () => {
    const advertised = roleFilterBuiltinTools(null, tools);
    expect(advertised.some((t) => t.mutates === true)).toBe(false);
    for (const t of tools.filter((x) => x.mutates)) {
      expect(advertised.map((a) => a.tool)).not.toContain(t.tool);
      expect(mayRunBuiltinTool(t.tool, true, null)).toBe(false);
    }
  });
});
