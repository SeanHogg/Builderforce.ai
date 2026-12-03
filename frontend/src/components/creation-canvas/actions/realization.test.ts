import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CANVAS_REALIZE_ACCOUNT_GATE, GUEST_GATED_CANVAS_TOOLS } from '@builderforce/creation-canvas-contract';

const mocks = vi.hoisted(() => ({
  token: vi.fn<() => string | null>(),
  build: vi.fn(),
  createRealization: vi.fn(),
  landing: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getStoredTenantToken: mocks.token }));
vi.mock('@/lib/builderforceApi', () => ({ toolsApi: {} }));
vi.mock('@/lib/realizationApi', () => ({ realizationApi: { build: mocks.build } }));
vi.mock('@/lib/canvasRealize', () => ({
  createCanvasRealization: mocks.createRealization,
  realizationCanvasLanding: mocks.landing,
  rankRealizationIdea: vi.fn(),
  listRealizationTargets: vi.fn(),
}));

import { readProvenance, type Actor } from '@/lib/canvasApprovalGate';
import { actsUnblockedBy, reviewPendingChanges } from '@/lib/canvas/approvalInbox';
import type { CanvasActionContext } from './context';
import { canvasRealizationActions } from './realization';

const TOOL = 'canvas_build_realization';

type Node = { id: string; position: { x: number; y: number }; data: Record<string, unknown> };

function harness(objects: Record<string, Node | { id: string; data: Record<string, unknown> }>, name = TOOL) {
  const added: Node[] = [];
  const ctx = {
    canEdit: true,
    requireAccount: vi.fn(),
    sessionId: 's1',
    t: (key: string) => key,
    stage: {
      object: (id: string | undefined) => (id ? objects[id] ?? null : null),
      createObject: (kind: string) => ({ id: `${kind}-${added.length + 1}`, position: { x: 0, y: 0 }, data: { kind } }),
      addObject: (_label: string, node: Node) => { added.push(node); },
    },
  } as unknown as CanvasActionContext;
  const tool = canvasRealizationActions(ctx).find((action) => action.name === name)!;
  return { ctx, tool, added };
}

const HUMAN: Actor = { kind: 'human', ref: 'user-1', name: 'Sean' };

/** The website `canvas_realize` lands, built by the real tool against mocked APIs. */
async function realizedWebsite(): Promise<Node> {
  mocks.createRealization.mockResolvedValue({ realization: { id: 'r1', targetKey: 'phone-line', title: 'Phone line', plan: { summary: 's', tasks: [], requiredConnectors: [], requiredSecrets: [] } } });
  mocks.landing.mockReturnValue({ website: { title: 'Phone line', subtitle: '', status: 'draft', pages: [], websiteTheme: {} }, delivery: {} });
  const { tool, added } = harness({}, 'canvas_realize');
  await tool.run({ idea: 'A phone line', targetKey: 'phone-line' });
  return added[0];
}

const website = (data: Record<string, unknown> = {}) => ({ site: { id: 'site', data: { kind: 'website', title: 'Phone line', ...data } } });

beforeEach(async () => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.token.mockReturnValue('tenant-token');
});

describe('canvas_realize', () => {
  it('links the website to its realization and leaves one pending entry by Brain', async () => {
    const site = await realizedWebsite();
    expect(site.data.realizationId).toBe('r1');
    const trail = readProvenance(site.data);
    expect(trail).toHaveLength(1);
    expect(trail[0]).toMatchObject({ field: 'realization', by: { kind: 'brain' }, source: 'realization:r1' });
    expect(trail[0].approvedBy).toBeUndefined();
  });

  it('puts "Approve and build" in front of a person, and a person can sign it', async () => {
    const site = await realizedWebsite();
    expect(actsUnblockedBy(site.data, HUMAN)).toEqual(['publish', 'build']);
    expect(reviewPendingChanges(site.data, HUMAN, '2026-12-02T00:00:00Z', 'approve')).toMatchObject({ ok: true, count: 1 });
  });
});

describe(TOOL, () => {
  it('is guest-gated in the contract beside canvas_realize', () => {
    expect(GUEST_GATED_CANVAS_TOOLS).toEqual(expect.arrayContaining(['canvas_realize', TOOL]));
  });

  it('opens the account gate with no tenant token and never builds', async () => {
    mocks.token.mockReturnValue(null);
    const { ctx, tool } = harness(website());
    const result = await tool.run({ realizationId: 'r1', objectId: 'site' });
    expect(result).toEqual({ requiresAccount: true, tool: TOOL, error: CANVAS_REALIZE_ACCOUNT_GATE });
    expect(ctx.requireAccount).toHaveBeenCalled();
    expect(mocks.build).not.toHaveBeenCalled();
  });

  it('rejects missing ids', async () => {
    const { tool } = harness(website());
    expect(await tool.run({ realizationId: ' ', objectId: 'site' })).toHaveProperty('error');
    expect(await tool.run({ realizationId: 'r1' })).toHaveProperty('error');
    expect(mocks.build).not.toHaveBeenCalled();
  });

  it('returns proposed without calling the API when the website has no approval', async () => {
    const { tool } = harness(website());
    const result = await tool.run({ realizationId: 'r1', objectId: 'site' });
    expect(result).toMatchObject({ ok: true, proposed: true, objectId: 'site', approval: 'awaiting-approval', awaitingApproval: true });
    expect(result).toHaveProperty('next');
    expect(mocks.build).not.toHaveBeenCalled();
  });

  it('cannot clear the default gate for the website canvas_realize landed', async () => {
    const site = await realizedWebsite();
    const { tool } = harness({ site: { ...site, id: 'site' } });
    expect(await tool.run({ realizationId: 'r1', objectId: 'site' })).toMatchObject({ proposed: true, approval: 'self-approval', awaitingApproval: true });
    expect(mocks.build).not.toHaveBeenCalled();
  });

  it('never builds twice', async () => {
    const { tool } = harness(website({ approvalMode: 'open', realizationBuiltAt: '2026-12-02T00:00:00Z', realizationUrl: 'https://live.example' }));
    expect(await tool.run({ realizationId: 'r1', objectId: 'site' })).toMatchObject({ ok: true, built: true, alreadyBuilt: true, url: 'https://live.example' });
    expect(mocks.build).not.toHaveBeenCalled();
  });

  it('does not count an approval the agent granted itself', async () => {
    const { tool } = harness(website({
      provenance: [{ id: 'p1', field: 'pages', from: '—', to: '3 rows', at: '2026-12-01T00:00:00Z', by: { kind: 'brain', ref: 'brain' } }],
    }));
    const result = await tool.run({ realizationId: 'r1', objectId: 'site' });
    expect(result).toMatchObject({ ok: true, proposed: true, approval: 'self-approval' });
    expect(mocks.build).not.toHaveBeenCalled();
  });

  it("still cannot build after a person signed: the desk's 'Approve and build' is the human path", async () => {
    const site = await realizedWebsite();
    const signed = reviewPendingChanges(site.data, HUMAN, '2026-12-02T00:00:00Z', 'approve');
    if (!signed.ok) throw new Error(signed.message);
    const { tool } = harness({ site: { ...site, id: 'site', data: { ...site.data, ...signed.patch } } });
    expect(await tool.run({ realizationId: 'r1', objectId: 'site' })).toMatchObject({ proposed: true, awaitingApproval: true });
    expect(mocks.build).not.toHaveBeenCalled();
  });

  it('builds under a standing delegation and reports the live URL', async () => {
    mocks.build.mockResolvedValue({ realization: null, result: { liveUrl: 'https://live.example', ingressUrl: 'https://ingress.example', warnings: [] } });
    const { tool } = harness(website({ approvalMode: 'autonomous' }));
    const result = await tool.run({ realizationId: 'r1', objectId: 'site' });
    expect(mocks.build).toHaveBeenCalledTimes(1);
    expect(mocks.build).toHaveBeenCalledWith('r1');
    expect(result).toMatchObject({ ok: true, built: true, reachable: true, url: 'https://live.example' });
  });

  it('passes a build failure through as the error', async () => {
    mocks.build.mockImplementation(async () => { throw new Error('Twilio connector missing'); });
    const { tool } = harness(website({ approvalMode: 'open' }));
    expect(await tool.run({ realizationId: 'r1', objectId: 'site' })).toEqual({ error: 'Twilio connector missing' });
  });
});
