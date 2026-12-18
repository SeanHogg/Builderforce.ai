import { describe, expect, it, vi } from 'vitest';

// `compactRow` replaced compactProject / compactSpec / compactWorkflowDef. The spec list must
// keep emitting `prdSnippet`; projects and workflow definitions keep `descriptionSnippet`.

const listSpecsMock = vi.fn(async (..._a: unknown[]) => [] as unknown[]);
vi.mock('../../prd/specStore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../prd/specStore')>()),
  listSpecs: (...a: unknown[]) => listSpecsMock(...a),
}));
vi.mock('../../../infrastructure/auth/segmentResolver', () => ({ resolveSegment: async () => 'seg-1' }));

// The catalog is loaded FIRST, as `catalogOrder.test.ts` loads it: `./shared` sits on an import cycle back to the catalog
// (shared → ManagerService → … → brain/agentReplyPrompt → builtinMcpService → salesTools → shared), so entering at `./shared`
// would evaluate salesTools against a half-loaded `./shared` (`SALES_STAGES is not iterable`).
import '../builtinMcpService';
import { compactRow, PROJECT_LIST_FIELDS, SPEC_LIST_FIELDS, WORKFLOW_DEF_LIST_FIELDS } from './shared';
import { SPECS_TOOLS } from './specsTools';
import { PROJECTS_TOOLS } from './projectsTools';
import { ALERTS_TOOLS } from './alertsTools';
import type { BuiltinCtx, BuiltinTool } from '../builtinToolContext';

const tool = (rows: BuiltinTool[], name: string): BuiltinTool => {
  const t = rows.find((r) => r.tool === name);
  if (!t) throw new Error(`no tool ${name}`);
  return t;
};

describe('compactRow', () => {
  it('regression: the snippet key defaults to descriptionSnippet', () => {
    expect(compactRow({ id: 1, name: 'n', secret: 's', description: '  a\n\nb  ' }, ['id', 'name'], 'description'))
      .toEqual({ id: 1, name: 'n', descriptionSnippet: 'a b' });
  });

  it('regression: an explicit snippetKey names the snippet (prdSnippet)', () => {
    expect(compactRow({ id: 1, prd: '# PRD' }, ['id'], 'prd', 'prdSnippet')).toEqual({ id: 1, prdSnippet: '# PRD' });
  });

  it('regression: no descFrom, an empty or a non-string column adds no snippet; undefined fields are dropped', () => {
    expect(compactRow({ id: 1, description: 'd' }, ['id', 'missing'])).toEqual({ id: 1 });
    expect(compactRow({ id: 1, description: '' }, ['id'], 'description')).toEqual({ id: 1 });
    expect(compactRow({ id: 1, prd: 42 }, ['id'], 'prd', 'prdSnippet')).toEqual({ id: 1 });
    expect(compactRow({ id: null }, ['id'])).toEqual({ id: null });
  });

  it('regression: the snippet is bounded to 160 chars plus an ellipsis', () => {
    const out = compactRow({ description: 'x'.repeat(500) }, [], 'description');
    expect(out.descriptionSnippet).toBe(`${'x'.repeat(160)}…`);
  });
});

describe('list tools emit their snippet key', () => {
  it('regression: specs.list emits prdSnippet over SPEC_LIST_FIELDS and drops the heavy bodies', async () => {
    listSpecsMock.mockResolvedValueOnce([
      { id: 's1', projectId: 3, goal: 'g', status: 'draft', kind: 'prd', createdAt: 'c', updatedAt: 'u', prd: 'The PRD body', archSpec: 'A'.repeat(1000), taskList: 'T' },
    ]);
    const ctx = { db: {}, tenantId: 7 } as unknown as BuiltinCtx;
    const out = await tool(SPECS_TOOLS, 'specs.list').run(ctx, {}) as { specs: Record<string, unknown>[] };
    expect(out.specs).toEqual([{ id: 's1', projectId: 3, goal: 'g', status: 'draft', kind: 'prd', createdAt: 'c', updatedAt: 'u', prdSnippet: 'The PRD body' }]);
    expect(Object.keys(out.specs[0]!).sort()).toEqual([...SPEC_LIST_FIELDS, 'prdSnippet'].sort());
  });

  it('regression: projects.list emits descriptionSnippet over PROJECT_LIST_FIELDS', async () => {
    const plain = { id: 1, key: 'P', name: 'Proj', status: 'active', modality: 'code', template: 't', description: 'About it', ownerSecret: 'x' };
    const ctx = { tenantId: 7, projects: { listProjects: async () => [{ toPlain: () => plain }] } } as unknown as BuiltinCtx;
    const out = await tool(PROJECTS_TOOLS, 'projects.list').run(ctx, {}) as { projects: Record<string, unknown>[] };
    expect(out.projects).toEqual([{ id: 1, key: 'P', name: 'Proj', status: 'active', modality: 'code', template: 't', descriptionSnippet: 'About it' }]);
    expect(Object.keys(out.projects[0]!).sort()).toEqual([...PROJECT_LIST_FIELDS, 'descriptionSnippet'].sort());
  });

  it('regression: workflow_definitions.list emits descriptionSnippet over WORKFLOW_DEF_LIST_FIELDS and drops the graph', async () => {
    const row = { id: 'w1', name: 'W', projectId: 3, runTargetRuntime: 'cloud', executionScope: 'project', createdAt: 'c', updatedAt: 'u', description: 'Does things', definition: '{"nodes":[]}', tenantId: 7, segmentId: 'seg-1' };
    const chain = { from: () => chain, where: () => chain, orderBy: () => chain, limit: async () => [row] };
    const ctx = { tenantId: 7, db: { select: () => chain } } as unknown as BuiltinCtx;
    const out = await tool(ALERTS_TOOLS, 'workflow_definitions.list').run(ctx, {}) as { workflowDefinitions: Record<string, unknown>[] };
    expect(out.workflowDefinitions).toEqual([{ id: 'w1', name: 'W', projectId: 3, runTargetRuntime: 'cloud', executionScope: 'project', createdAt: 'c', updatedAt: 'u', descriptionSnippet: 'Does things' }]);
    expect(Object.keys(out.workflowDefinitions[0]!).sort()).toEqual([...WORKFLOW_DEF_LIST_FIELDS, 'descriptionSnippet'].sort());
  });
});
