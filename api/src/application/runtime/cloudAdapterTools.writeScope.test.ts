/**
 * HOST-G015 (round 4, M7): a write-scoped run is offered — and may dispatch — ONLY the
 * allowlisted platform tools (`SCOPED_RUN_PLATFORM_TOOLS`), never a task, PRD, memory or
 * chat writer.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ call: vi.fn(async (..._a: unknown[]) => ({ ok: true })) }));
const CATALOG: Record<string, string> = {
  builtin_skills_read: 'skills.read',
  builtin_tasks_create: 'tasks.create',
  builtin_memory_remember: 'memory.remember',
};
vi.mock('../trust/trustService', () => ({ inspectOutboundContent: vi.fn(async () => ({ ok: true })) }));
vi.mock('./cloudToolEvents', () => ({ recordCloudToolEvent: vi.fn() }));
vi.mock('../llm/builtinMcpService', () => ({
  callBuiltinTool: h.call,
  builtinToolMutates: () => false,
  cloudAgentPlatformToolSchemas: () => Object.keys(CATALOG).map((name) => ({ type: 'function', function: { name, description: '', parameters: { type: 'object', properties: {} } } })),
  resolveCloudAgentPlatformTool: (name: string) => CATALOG[name],
}));
vi.mock('./cloudAgent/auditAnalysis', () => ({ ANALYZE_CODEBASE_TOOL: 'analyze_codebase', withSavedAnalysis: vi.fn() }));

import { platformToolSchemasFor, platformTools, SCOPED_RUN_PLATFORM_TOOLS } from './cloudAdapterTools';
import { SKILLS_READ_TOOL } from '../llm/skillLibraryToolCatalog';

const args = { env: {} as never, db: {} as never, tenantId: 1, projectId: 2, meterExecutionId: 3, executionId: 3 };
const names = (schemas: ReadonlyArray<{ function: { name: string } }>) => schemas.map((s) => s.function.name);

beforeEach(() => vi.clearAllMocks());

describe('platform tools of a write-scoped run', () => {
  it('regression: a scoped run is offered exactly the allowlist', () => {
    expect(names(platformToolSchemasFor(undefined, true))).toEqual(['builtin_skills_read']);
    expect(names(platformTools({ ...args, writeScoped: true }).schemas())).toEqual(['builtin_skills_read']);
  });

  it('regression: a scoped run cannot dispatch a writer even by naming it', async () => {
    const tools = platformTools({ ...args, writeScoped: true });
    expect(tools.handles('builtin_tasks_create')).toBe(false);
    const out = await tools.dispatch('builtin_tasks_create', {});
    expect(out.isError).toBe(true);
    expect(h.call).not.toHaveBeenCalled();
  });

  it('an ordinary run keeps every curated tool', () => {
    expect(names(platformToolSchemasFor(undefined))).toEqual(Object.keys(CATALOG));
    expect(platformTools(args).handles('builtin_tasks_create')).toBe(true);
  });

  it('the allowlist names the skill library catalog id', () => {
    expect([...SCOPED_RUN_PLATFORM_TOOLS]).toEqual([SKILLS_READ_TOOL]);
  });
});
