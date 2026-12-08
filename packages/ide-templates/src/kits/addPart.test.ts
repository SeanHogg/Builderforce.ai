import { describe, expect, it } from 'vitest';
import { addKitPart } from './addPart';
import { composeKit } from './compose';

const base = () => composeKit('react-node');
const project = (manifest: Record<string, unknown>, existingFiles: Record<string, string | undefined> = {}) => ({ manifest, existingFiles });

describe('addKitPart', () => {
  it('merges the agent team into a manifest with services, keeping everything else', () => {
    const kit = base();
    const result = addKitPart(project(kit.manifest as unknown as Record<string, unknown>), 'growth-workforce');
    expect(result.issues).toEqual([]);
    expect(result.unchanged).toBe(false);
    expect(result.manifest.services).toEqual(kit.manifest.services);
    expect(result.manifest.ingress).toEqual(kit.manifest.ingress);
    expect(Object.keys(result.manifest.agents as object)).toEqual(['executive', 'research', 'content', 'sales', 'knowledge']);
    expect(Object.keys(result.manifest.capabilities as object)).toEqual(expect.arrayContaining(['agents', 'workforce', 'intelligence']));
    expect(result.manifest.resources).toEqual({ ai: { type: 'ai' } });
    expect(Object.keys(result.writes).every((path) => path.startsWith('agents/'))).toBe(true);
    expect(result.writes['agents/executive.md']).toContain('Executive');
  });

  it('uses the same paths and bytes as composing the part in a kit', () => {
    const composed = composeKit('agents');
    const result = addKitPart(project({ version: 1, name: 'x', services: {} }), 'agents');
    for (const [path, content] of Object.entries(result.writes)) expect(composed.files[path]).toBe(content);
    expect(Object.keys(result.writes).sort()).toEqual(Object.keys(composed.files).filter((path) => path.startsWith('agents/')).sort());
  });

  it('is idempotent: a second apply is unchanged, with no writes and the same manifest', () => {
    const first = addKitPart(project({ version: 1, name: 'x', services: {} }), 'agents');
    const second = addKitPart(project(first.manifest, first.writes), 'agents');
    expect(second).toEqual({ issues: [], unchanged: true, manifest: first.manifest, writes: {} });
  });

  it('writes only the files that are missing', () => {
    const first = addKitPart(project({ version: 1, name: 'x', services: {} }), 'agents');
    const { 'agents/tester.md': missing, ...rest } = first.writes;
    const again = addKitPart(project(first.manifest, rest), 'agents');
    expect(again.unchanged).toBe(false);
    expect(again.writes).toEqual({ 'agents/tester.md': missing });
  });

  it('regression: a conflicting agent id is an issue and writes nothing', () => {
    const manifest = { version: 1, name: 'x', services: {}, agents: { coordinator: { role: 'other', instructions: 'x.md', tools: [], budget: {} } } };
    const result = addKitPart(project(manifest), 'agents');
    expect(result.issues).toContainEqual(expect.objectContaining({ code: 'agent-conflict', key: 'coordinator' }));
    expect(result.writes).toEqual({});
    expect(result.manifest).toBe(manifest);
    expect(result.unchanged).toBe(false);
  });

  it('regression: a capability or resource with different content is an issue', () => {
    const capability = addKitPart(project({ version: 1, name: 'x', capabilities: { agents: { maxAgents: 1 } } }), 'agents');
    expect(capability.issues).toContainEqual(expect.objectContaining({ code: 'capability-conflict', key: 'agents' }));
    const resource = addKitPart(project({ version: 1, name: 'x', resources: { ai: { type: 'postgres' } } }), 'growth-workforce');
    expect(resource.issues).toContainEqual(expect.objectContaining({ code: 'resource-conflict', key: 'ai' }));
    expect(resource.writes).toEqual({});
  });

  it('regression: a file that exists with different content is an issue and writes nothing', () => {
    const result = addKitPart(project({ version: 1, name: 'x' }, { 'agents/coordinator.md': 'mine' }), 'agents');
    expect(result.issues).toContainEqual(expect.objectContaining({ code: 'path-conflict', key: 'agents/coordinator.md' }));
    expect(result.writes).toEqual({});
  });

  it('an unknown part, or one that is not an extra, is an issue', () => {
    expect(addKitPart(project({ version: 1, name: 'x' }), 'nope').issues[0]?.code).toBe('unknown-extra');
    expect(addKitPart(project({ version: 1, name: 'x' }), 'react-vite').issues[0]?.code).toBe('unknown-extra');
  });

  it('adds what the part attaches to an existing service, and refuses when the service is missing', () => {
    const kit = base();
    const merged = addKitPart(project(kit.manifest as unknown as Record<string, unknown>), 'postgres');
    expect(merged.issues).toEqual([]);
    expect((merged.manifest.services as Record<string, { uses?: string[] }>).api!.uses).toEqual(['db']);
    expect(addKitPart(project({ version: 1, name: 'x', services: {} }), 'postgres').issues[0]?.code).toBe('unknown-service');
  });
});
