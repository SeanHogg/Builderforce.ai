import { describe, expect, it, vi } from 'vitest';
import { toolNamed, toolRequestPorts } from './toolRequestPorts';

describe('toolNamed', () => {
  const tools = [{ name: 'spawn_agent' }, { name: 'memory_recall', wireName: 'builderforce__memory_recall' }];
  it('regression: finds a tool by its catalog name or its wire name, in any iterable', () => {
    expect(toolNamed(tools, 'spawn_agent')).toBe(tools[0]);
    expect(toolNamed(new Set(tools), 'builderforce__memory_recall')).toBe(tools[1]);
    expect(toolNamed(tools, 'nope')).toBeUndefined();
  });
});

describe('toolRequestPorts', () => {
  it('tells each requested call to the tool that declared a hook, in order, and skips the rest', () => {
    const seen: string[] = [];
    const ports = toolRequestPorts(
      (name) => (name === 'spawn_agent' ? { onRequested: (args) => seen.push(`req:${String(args.task)}`), onAbandoned: (args) => seen.push(`gone:${String(args.task)}`) } : undefined),
      vi.fn(),
    );
    ports.onToolsRequested([{ name: 'spawn_agent', args: { task: 'a' } }, { name: 'read_file', args: {} }, { name: 'spawn_agent', args: { task: 'b' } }]);
    ports.onToolAbandoned({ name: 'spawn_agent', args: { task: 'a' } });
    expect(seen).toEqual(['req:a', 'req:b', 'gone:a']);
  });

  it('regression: a hook that throws is reported and never stops the other calls', () => {
    const report = vi.fn();
    const seen: string[] = [];
    const ports = toolRequestPorts(
      (name) => ({ onRequested: () => { if (name === 'bad') throw new Error('boom'); seen.push(name); } }),
      report,
    );
    ports.onToolsRequested([{ name: 'bad', args: {} }, { name: 'good', args: {} }]);
    expect(report).toHaveBeenCalledWith('bad', expect.any(Error));
    expect(seen).toEqual(['good']);
  });
});
