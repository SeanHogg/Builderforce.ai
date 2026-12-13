import { describe, expect, it, vi } from 'vitest';
import { runSpawnAgent, type SpawnAgentPorts } from './spawnAgent';

function ports(over: Partial<SpawnAgentPorts> = {}): SpawnAgentPorts {
  return {
    resolve: async () => ({ ok: true, as: { who: 'clone' } }),
    handOff: { spawn: vi.fn(async () => ({ ok: true as const, handle: 'h1' })) },
    ...over,
  };
}

describe('runSpawnAgent', () => {
  it('requires a task and a role', async () => {
    expect(JSON.parse(await runSpawnAgent({}, ports())).error).toContain('task is required');
    const noRole = JSON.parse(await runSpawnAgent({ task: 'refactor the parser module and its tests' }, ports()));
    expect(noRole.ok).toBe(false);
  });

  it('hands the resolved persona to the host hand-off and returns its answer with the staffing note', async () => {
    const p = ports({ resolve: async () => ({ ok: true, as: { who: 'clone' }, note: 'Ada took it' }) });
    const out = JSON.parse(await runSpawnAgent({ task: 'implement the new parser module with tests', role: 'code', label: 'parser', as_agent: 'ada' }, p));
    expect(out).toMatchObject({ ok: true, handle: 'h1', staffing: 'Ada took it' });
    expect(p.handOff.spawn).toHaveBeenCalledWith(expect.objectContaining({ label: 'parser', role: 'code', as: { who: 'clone' } }));
  });

  it('regression: a refused persona never starts a child', async () => {
    const p = ports({ resolve: async () => ({ ok: false, error: 'not on the roster' }) });
    const out = JSON.parse(await runSpawnAgent({ task: 'implement the new parser module with tests', role: 'review' }, p));
    expect(out).toMatchObject({ ok: false, error: 'not on the roster' });
    expect(p.handOff.spawn).not.toHaveBeenCalled();
  });
});
