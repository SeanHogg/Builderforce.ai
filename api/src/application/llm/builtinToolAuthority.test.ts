import { describe, expect, it } from 'vitest';
import { assertMayRunBuiltinTool, mayRunBuiltinTool } from './builtinToolAuthority';
import { TenantRole } from '../../domain/shared/types';

describe('mayRunBuiltinTool — the tool-path twin of the route gates', () => {
  it('refuses a contributor every workspace write: tasks, projects, agents, runs', () => {
    for (const tool of ['tasks.create', 'tasks.update', 'projects.create', 'project_agents.add', 'cloud_agents.create', 'chats.dispatch_agent', 'attachments.write']) {
      expect(mayRunBuiltinTool(tool, true, TenantRole.CONTRIBUTOR)).toBe(false);
      expect(mayRunBuiltinTool(tool, true, TenantRole.VIEWER)).toBe(false);
      expect(() => assertMayRunBuiltinTool(tool, true, TenantRole.CONTRIBUTOR)).toThrow(/'developer' role/);
    }
  });

  it('admits developer and above to workspace writes', () => {
    for (const role of [TenantRole.DEVELOPER, TenantRole.MANAGER, TenantRole.OWNER]) {
      expect(mayRunBuiltinTool('tasks.create', true, role)).toBe(true);
    }
  });

  it('lets any member write only their OWN chat and session rows, and record their work delta', () => {
    for (const tool of ['brain.create', 'brain.update', 'brain.delete', 'chats.link_ticket', 'chats.consolidate', 'my_sessions.revoke', 'tickets.from_delta']) {
      expect(mayRunBuiltinTool(tool, true, TenantRole.CONTRIBUTOR)).toBe(true);
    }
  });

  it('never gates a read, and refuses a role-less (agent/server) caller every mutating tool', () => {
    expect(mayRunBuiltinTool('tasks.list', false, TenantRole.VIEWER)).toBe(true);
    expect(mayRunBuiltinTool('projects.create', true, null)).toBe(false);
  });

  it('refuses an unknown role rather than defaulting it in', () => {
    expect(mayRunBuiltinTool('tasks.create', true, 'member')).toBe(false);
  });

  it('regression: a mutating tool with no role fails CLOSED', () => {
    expect(mayRunBuiltinTool('tasks.create', true, undefined)).toBe(false);
    expect(mayRunBuiltinTool('tasks.create', true, null)).toBe(false);
    expect(mayRunBuiltinTool('brain.create', true, undefined)).toBe(false);
    expect(() => assertMayRunBuiltinTool('tasks.create', true, undefined)).toThrow(/caller has 'none'/);
    expect(() => assertMayRunBuiltinTool('tasks.create', true, null)).toThrow(/caller has 'none'/);
  });

  it('regression: read-only tools stay allowed with no role; developer still writes', () => {
    expect(mayRunBuiltinTool('tasks.list', false, undefined)).toBe(true);
    expect(mayRunBuiltinTool('tasks.list', false, null)).toBe(true);
    expect(mayRunBuiltinTool('tasks.create', true, TenantRole.DEVELOPER)).toBe(true);
  });
});
