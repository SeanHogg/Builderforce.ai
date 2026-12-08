import { describe, expect, it } from 'vitest';
import { canvasMemoryPorts } from './canvasMemoryPorts';

describe('canvasMemoryPorts', () => {
  it('regression: a local (account-less) board has no memory ports', () => {
    expect(canvasMemoryPorts({ projectId: 1, nodes: [], persistence: 'local', memoryEnabled: true })).toEqual({});
  });
  it('regression: a board with no project has no memory ports', () => {
    expect(canvasMemoryPorts({ projectId: null, nodes: [], persistence: 'server', memoryEnabled: true })).toEqual({});
  });
  it('memory off keeps recall off but PreFetch on (the project grounding is not the Evermind switch)', () => {
    const ports = canvasMemoryPorts({ projectId: 7, nodes: [], persistence: 'server', memoryEnabled: false });
    expect(ports.evermind).toBeUndefined();
    expect(ports.prefetch).toBeDefined();
  });
  // regression: the canvas passes the SAME Evermind hooks the web chat does (recall, memory-first answer, answer-cache write = learn),
  // behind the same memory switch; it used to drop the learn half.
  it('regression: memory on passes recall, the memory-first answer and the learn (answer-cache) write', () => {
    const ports = canvasMemoryPorts({ projectId: 7, nodes: [], persistence: 'server', memoryEnabled: true });
    expect(typeof ports.evermind?.recall).toBe('function');
    expect(typeof ports.evermind?.cacheAnswer).toBe('function');
    expect(typeof ports.evermind?.answer).toBe('function');
  });
});
