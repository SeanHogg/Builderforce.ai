import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreationObjectKind } from '@builderforce/creation-canvas-contract';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import { ApiRequestError } from '@/lib/apiClient';
import { hasLiveAnatomy, loadAnatomyLive, readCanvasAnatomy } from '.';

const api = vi.hoisted(() => ({
  getEmailCampaign: vi.fn(), listSenders: vi.fn(), listAudiences: vi.fn(), listConnections: vi.fn(),
  getCampaign: vi.fn(), getDefinition: vi.fn(), readPipeline: vi.fn(), fetchRuns: vi.fn(),
}));

vi.mock('@/lib/growthApi', async (original) => {
  const actual = await original<typeof import('@/lib/growthApi')>();
  return { ...actual, growthApi: { ...actual.growthApi, getCampaign: api.getEmailCampaign, listSenders: api.listSenders, listAudiences: api.listAudiences } };
});
vi.mock('@/lib/mailboxApi', async (original) => ({ ...await original<typeof import('@/lib/mailboxApi')>(), mailboxApi: { listConnections: api.listConnections } }));
vi.mock('@/lib/socialApi', async (original) => ({ ...await original<typeof import('@/lib/socialApi')>(), socialApi: { getCampaign: api.getCampaign } }));
vi.mock('@/lib/builderforceApi', async (original) =>
  ({ ...await original<typeof import('@/lib/builderforceApi')>(), workflowDefinitions: { get: api.getDefinition } }));
vi.mock('@/lib/founderOpsApi', async (original) => ({ ...await original<typeof import('@/lib/founderOpsApi')>(), readPipeline: api.readPipeline }));
vi.mock('@/lib/qa/api', async (original) => ({ ...await original<typeof import('@/lib/qa/api')>(), fetchRuns: api.fetchRuns }));

const node = (kind: CreationObjectKind, data: Record<string, unknown> = {}): CanvasObject =>
  ({ id: 'it', type: 'creation', position: { x: 0, y: 0 }, data: { kind, title: 'It', ...data } });
const load = (object: CanvasObject, projectId: number | null = 7) => loadAnatomyLive(object, { projectId });

beforeEach(() => { for (const call of Object.values(api)) call.mockReset(); });

describe('loading the server half of an anatomy', () => {
  it('asks nothing for a kind with no server half, or a card bound to no record', async () => {
    expect(hasLiveAnatomy(node('dataset'))).toBe(false);
    expect(hasLiveAnatomy(node('workflow'))).toBe(true);
    const unbound = [
      node('dataset'), node('note'), node('emailCampaign'), node('emailCampaign', { campaignId: 'draft' }), node('socialCampaign'),
      node('workflow', { resourceId: 'task:4' }), node('testPlan'), node('salesPipeline', { cards: [{ id: '1', title: 'Typed by hand' }] }),
    ];
    for (const object of unbound) expect(await load(object)).toBeNull();
    for (const call of Object.values(api)) expect(call).not.toHaveBeenCalled();
  });

  it('reads an email campaign’s counters and the reasons it cannot send', async () => {
    const campaign = {
      id: 4, subject: 'Hi', status: 'draft', transport: 'platform', senderIdentityId: 1, audienceId: 2, startedAt: null, sent: 0, failed: 0, opened: 0, clicked: 0,
    };
    api.getEmailCampaign.mockResolvedValue({ campaign });
    api.listSenders.mockResolvedValue({ senders: [] });
    api.listAudiences.mockResolvedValue({ audiences: [{ id: 2, memberCount: 9 }] });
    api.listConnections.mockResolvedValue({ connections: [] });
    const live = await load(node('emailCampaign', { campaignId: '4' }));
    expect(live).toEqual({ live: { startedAt: null, sent: 0, failed: 0, opened: 0, clicked: 0, blockers: ['sender'] } });
    // Regression: the stored zeros of a draft never become a measured zero.
    const reading = readCanvasAnatomy({ nodes: [node('emailCampaign', { campaignId: '4' })], edges: [] }, 'it', live)!;
    expect(reading.flow.edges.every(({ measure }) => measure.state === 'not_measured')).toBe(true);
    expect(api.getEmailCampaign).toHaveBeenCalledWith(4);
    // A campaign that was deleted is a card bound to nothing. Any other refusal is a failure.
    api.getEmailCampaign.mockRejectedValueOnce(new ApiRequestError('gone', 404)).mockRejectedValueOnce(new ApiRequestError('down', 503));
    expect(await load(node('emailCampaign', { campaignId: 99 }))).toBeNull();
    await expect(load(node('emailCampaign', { campaignId: 99 }))).rejects.toThrow('down');
  });

  it('reads each social post’s status', async () => {
    const post = { id: 1, network: 'x', accountName: 'Acme', status: 'uploading', uploadPercent: 40, error: null };
    api.getCampaign.mockResolvedValue({ campaign: { posts: [{ ...post, body: 'long text' }], blockers: [{ code: 'noCopy' }] }, accounts: [] });
    expect(await load(node('socialCampaign', { campaignId: 3 }))).toEqual({ live: { posts: [post], blockers: [{ code: 'noCopy' }] } });
    expect(api.getCampaign).toHaveBeenCalledWith(3);
  });

  it('reads a workflow’s graph and names its step kinds from the step catalog', async () => {
    const step = { id: 'a', label: '', kind: 'web-search', position: { x: 0, y: 0 }, config: { secret: 'x' } };
    api.getDefinition.mockResolvedValue({ definition: { nodes: [step], edges: [] } });
    expect(await load(node('workflow', { resourceId: 'workflow:def-9' }))).toEqual({
      live: { definition: { nodes: [{ id: 'a', label: '', kindName: { key: 'evermindBuild.nodeKind.webSearch.label' } }], edges: [] } },
    });
    expect(api.getDefinition).toHaveBeenCalledWith('def-9');
  });

  it('reads a projected pipeline as the card’s own reader does', async () => {
    api.readPipeline.mockResolvedValue({ stages: ['new'], lanes: [], cards: [{ id: 'd1', dealId: 1, title: 'Acme', stage: 'new', valueCents: null }] });
    expect(await load(node('salesPipeline', { cards: [{ id: 'd1', dealId: 1, title: 'Acme' }] }))).toEqual({
      stages: [{ stage: 'new', count: 1, unpriced: 1 }], deals: [{ id: 'd1', title: 'Acme', stage: 'new', priced: false }],
    });
  });

  it('keeps the runs against the plan’s own address, and no more than fifty', async () => {
    const runs = Array.from({ length: 60 }, (_, index) => ({ id: `r${index}`, testName: null, status: 'passed', targetUrl: 'https://App.test/' }));
    api.fetchRuns.mockResolvedValue({ runs: [{ id: 'other', testName: null, status: 'failed', targetUrl: 'https://else.test' }, ...runs] });
    const live = await load(node('testPlan', { targetUrl: 'https://app.test' })) as { live: { runs: { id: string }[] } };
    expect(live.live.runs).toHaveLength(50);
    expect(live.live.runs[0]).toEqual({ id: 'r0', testName: null, status: 'passed' });
  });

  it('lets a failed request reach the caller', async () => {
    api.getCampaign.mockRejectedValue(new Error('offline'));
    await expect(load(node('socialCampaign', { campaignId: 3 }))).rejects.toThrow('offline');
  });
});
