import { describe, expect, it } from 'vitest';
import { agentBriefPath, agentTeamFiles, applyAgentDeclaration, applyAgentTeam } from './applyAgentTeam';
import { composeKit } from './compose';

const withManifest = (manifest: unknown) => `${JSON.stringify(manifest, null, 2)}\n`;

describe('applyAgentTeam', () => {
  it('lists the files a team writes, by alias too, and none for an unknown team', () => {
    expect(agentTeamFiles('agents')).toContain('agents/coordinator.md');
    expect(agentTeamFiles('nope')).toEqual([]);
    expect(agentTeamFiles('postgres')).toEqual([]);
  });

  it('regression: no manifest builds on the base manifest, keeping its services, and never writes a README', () => {
    const base = { version: 1, name: 'shop', services: { web: { type: 'static' } } };
    const result = applyAgentTeam({ manifestText: undefined, baseManifest: base, existingFiles: {}, team: 'growth-workforce' });
    expect(result.issues).toEqual([]);
    const merged = JSON.parse(result.manifestText!);
    expect(merged.services).toEqual(base.services);
    expect(Object.keys(merged.agents)).toEqual(result.agents);
    expect(Object.keys(result.writes).every((path) => path.startsWith('agents/'))).toBe(true);
    expect(result.writes).not.toHaveProperty('README.md');
    expect(result.unchanged).toBe(false);
    expect(base).toEqual({ version: 1, name: 'shop', services: { web: { type: 'static' } } });
  });

  it('no manifest and no base: a minimal v1 manifest carries the team', () => {
    const result = applyAgentTeam({ manifestText: undefined, existingFiles: {}, team: 'agents' });
    const merged = JSON.parse(result.manifestText!);
    expect(merged).toMatchObject({ version: 1, services: {} });
    expect(result.agents).toEqual(['coordinator', 'developer', 'tester']);
  });

  it('merges into a manifest and returns only the TEAM agents, not the whole manifest\'s', () => {
    const manifest = { version: 1, name: 'x', services: {}, agents: { mine: { role: 'r', instructions: 'm.md', tools: [], budget: {} } } };
    const result = applyAgentTeam({ manifestText: withManifest(manifest), existingFiles: {}, team: 'agents' });
    expect(result.agents).toEqual(['coordinator', 'developer', 'tester']);
    expect(Object.keys(JSON.parse(result.manifestText!).agents)).toEqual(['mine', 'coordinator', 'developer', 'tester']);
  });

  it('regression: only briefs missing leaves the manifest unwritten', () => {
    const first = applyAgentTeam({ manifestText: withManifest({ version: 1, name: 'x', services: {} }), existingFiles: {}, team: 'agents' });
    const { 'agents/tester.md': missing, ...held } = first.writes;
    const again = applyAgentTeam({ manifestText: first.manifestText, existingFiles: held, team: 'agents' });
    expect(again.manifestText).toBeUndefined();
    expect(again.writes).toEqual({ 'agents/tester.md': missing });
    expect(again.unchanged).toBe(false);
  });

  it('is idempotent: everything present is unchanged, with no writes', () => {
    const first = applyAgentTeam({ manifestText: withManifest({ version: 1, name: 'x', services: {} }), existingFiles: {}, team: 'agents' });
    const again = applyAgentTeam({ manifestText: first.manifestText, existingFiles: first.writes, team: 'agents' });
    expect(again).toMatchObject({ issues: [], writes: {}, unchanged: true });
    expect(again.manifestText).toBeUndefined();
  });

  it('a conflict is an issue and nothing is offered to write', () => {
    const manifest = { version: 1, name: 'x', agents: { coordinator: { role: 'other', instructions: 'x.md', tools: [], budget: {} } } };
    const result = applyAgentTeam({ manifestText: withManifest(manifest), existingFiles: {}, team: 'agents' });
    expect(result.issues).toContainEqual(expect.objectContaining({ code: 'agent-conflict' }));
    expect(result.writes).toEqual({});
    expect(result.manifestText).toBeUndefined();
  });

  it('a manifest that is not JSON, or not an object, is reported, not merged', () => {
    expect(applyAgentTeam({ manifestText: '{nope', existingFiles: {}, team: 'agents' }).invalidManifest).toBe('json');
    expect(applyAgentTeam({ manifestText: '[1]', existingFiles: {}, team: 'agents' }).invalidManifest).toBe('object');
  });

  it('an unknown team is an unknown-extra issue', () => {
    const result = applyAgentTeam({ manifestText: undefined, existingFiles: {}, team: 'nope' });
    expect(result.issues[0]?.code).toBe('unknown-extra');
  });

  it('writes the same bytes as composing the team', () => {
    const composed = composeKit('agents');
    const result = applyAgentTeam({ manifestText: undefined, existingFiles: {}, team: 'agents' });
    for (const [path, content] of Object.entries(result.writes)) expect(composed.files[path]).toBe(content);
  });
});

describe('applyAgentDeclaration — one agent, the team path', () => {
  const app = withManifest({ version: 1, name: 'shop', services: { web: { type: 'static' } } });
  const declaration = { role: 'support', tools: ['env.fs.read'] };

  it('declares the agent, opts the app into agents and writes its brief', () => {
    const result = applyAgentDeclaration({ manifestText: app, existingFiles: {}, agentId: 'helpdesk', declaration, brief: '# Helpdesk\n' });
    expect(result.issues).toEqual([]);
    expect(result.agents).toEqual(['helpdesk']);
    expect(result.writes).toEqual({ [agentBriefPath('helpdesk')]: '# Helpdesk\n' });
    const merged = JSON.parse(result.manifestText!);
    expect(merged.agents.helpdesk).toEqual({ ...declaration, instructions: 'agents/helpdesk.md' });
    expect(merged.capabilities).toEqual({ agents: {} });
    expect(merged.resources).toEqual({ ai: { type: 'ai' } });
    expect(merged.services).toEqual({ web: { type: 'static' } });
  });

  it('keeps the ceilings and ai resource a manifest already sets, and is a no-op the second time', () => {
    const own = withManifest({ version: 1, name: 'shop', services: {}, capabilities: { agents: { maxAgents: 2 } }, resources: { ai: { type: 'ai', models: ['x'] } } });
    const first = applyAgentDeclaration({ manifestText: own, existingFiles: {}, agentId: 'helpdesk', declaration });
    const merged = JSON.parse(first.manifestText!);
    expect(merged.capabilities).toEqual({ agents: { maxAgents: 2 } });
    expect(merged.resources).toEqual({ ai: { type: 'ai', models: ['x'] } });
    const again = applyAgentDeclaration({ manifestText: first.manifestText, existingFiles: {}, agentId: 'helpdesk', declaration });
    expect(again).toMatchObject({ issues: [], unchanged: true });
    expect(again.manifestText).toBeUndefined();
  });

  it('refuses a different agent of the same id, and an unparsable manifest', () => {
    const taken = withManifest({ version: 1, name: 'shop', services: {}, agents: { helpdesk: { role: 'sales' } } });
    expect(applyAgentDeclaration({ manifestText: taken, existingFiles: {}, agentId: 'helpdesk', declaration }).issues[0]?.code).toBe('agent-conflict');
    expect(applyAgentDeclaration({ manifestText: '{', existingFiles: {}, agentId: 'helpdesk', declaration }).invalidManifest).toBe('json');
  });
});
