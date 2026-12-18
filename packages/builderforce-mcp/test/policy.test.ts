import { describe, expect, it, vi } from 'vitest';
import { canCallTool, protectToolOutput, safeToolError, type ToolGate } from '../src/policy.js';
import { requiresWriteApproval, type McpToolEntry, type ToolEffect } from '../src/tool.js';

const tool = (effect: ToolEffect, name = 't'): McpToolEntry => ({
  name, description: 'd', inputSchema: { type: 'object' }, effect, surfaces: [],
});

describe('requiresWriteApproval', () => {
  it('read needs none; write and external do', () => {
    expect(requiresWriteApproval({ effect: 'read' })).toBe(false);
    expect(requiresWriteApproval({ effect: 'write' })).toBe(true);
    expect(requiresWriteApproval({ effect: 'external' })).toBe(true);
  });
  it('a relay entry needs approval unless it says mutates:false', () => {
    expect(requiresWriteApproval({ mutates: false })).toBe(false);
    expect(requiresWriteApproval({ mutates: true })).toBe(true);
    expect(requiresWriteApproval({})).toBe(true);
  });
});

describe('canCallTool', () => {
  it('allows a read tool through an empty gate', async () => {
    expect(await canCallTool({}, tool('read'), {})).toBe(true);
  });

  it('denies a write tool when the gate has no approveWrite (fail closed)', async () => {
    expect(await canCallTool({}, tool('write'), {})).toBe(false);
    expect(await canCallTool({}, tool('external'), {})).toBe(false);
  });

  it('denies when allows() says no, without asking for approval', async () => {
    const approveWrite = vi.fn(() => true);
    const gate: ToolGate = { allows: () => false, approveWrite };
    expect(await canCallTool(gate, tool('write'), {})).toBe(false);
    expect(await canCallTool(gate, tool('read'), {})).toBe(false);
    expect(approveWrite).not.toHaveBeenCalled();
  });

  it('awaits an async allows()', async () => {
    expect(await canCallTool({ allows: async () => false }, tool('read'), {})).toBe(false);
    expect(await canCallTool({ allows: async () => true }, tool('read'), {})).toBe(true);
  });

  it('asks approveWrite for a write tool, with the tool and its args', async () => {
    const approveWrite = vi.fn(async () => true);
    const t = tool('write');
    expect(await canCallTool({ approveWrite }, t, { path: 'a' })).toBe(true);
    expect(approveWrite).toHaveBeenCalledWith(t, { path: 'a' });
  });

  it('only a strict `true` approves', async () => {
    expect(await canCallTool({ approveWrite: () => false }, tool('write'), {})).toBe(false);
    expect(await canCallTool({ approveWrite: (() => 1) as unknown as ToolGate['approveWrite'] }, tool('write'), {})).toBe(false);
  });

  it('never asks approveWrite for a read tool', async () => {
    const approveWrite = vi.fn(() => false);
    expect(await canCallTool({ approveWrite }, tool('read'), {})).toBe(true);
    expect(approveWrite).not.toHaveBeenCalled();
  });
});

describe('safeToolError', () => {
  it('redacts secrets in a failure message', () => {
    expect(safeToolError('workspace__search', 'failed: password=hunter2hunter2')).toBe('failed: password=***');
  });
  it('redacts a JSON error body structurally', () => {
    expect(safeToolError('t', '{"error":"x","password":"hunter2"}')).toBe('{"error":"x","password":"[REDACTED]"}');
  });
  it('fits an oversized message under the tool cap', () => {
    const big = 'line of output\n'.repeat(20_000);
    expect(safeToolError('t', big).length).toBeLessThan(big.length);
  });
  it('passes a short clean message through', () => {
    expect(safeToolError('t', 'not found')).toBe('not found');
  });
});

describe('protectToolOutput', () => {
  it('passes null and undefined through', () => {
    expect(protectToolOutput('t', null)).toBeNull();
    expect(protectToolOutput('t', undefined)).toBeUndefined();
  });

  it('redacts a string result', () => {
    expect(protectToolOutput('t', 'GITHUB_TOKEN=abc123xyz')).toBe('GITHUB_TOKEN=***');
  });

  it('redacts an object result deeply and keeps its shape', () => {
    expect(protectToolOutput('t', { ok: true, n: 3, password: 'x', rows: [{ token: 'y', name: 'a' }] })).toEqual({
      ok: true, n: 3, password: '[REDACTED]', rows: [{ token: '[REDACTED]', name: 'a' }],
    });
  });

  it('returns small numbers and booleans unchanged', () => {
    expect(protectToolOutput('t', 5)).toBe(5);
    expect(protectToolOutput('t', false)).toBe(false);
  });

  it('keeps a huge result bounded (truncated, never the full payload) and still redacted', () => {
    const rows = Array.from({ length: 50_000 }, (_, i) => ({ i, note: `row number ${i} with some padding text` }));
    const out = protectToolOutput('t', { password: 'x', rows });
    expect(JSON.stringify(out).length).toBeLessThan(JSON.stringify({ rows }).length);
    expect(JSON.stringify(out)).not.toContain('"password":"x"');
  });
});
