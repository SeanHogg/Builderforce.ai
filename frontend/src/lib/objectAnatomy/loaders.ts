/**
 * The server half of an anatomy: one typed loader per kind whose truth is not on the card.
 *
 * Each uses the client that kind already has. A loader answers null when the card is not bound to a server record, which is a
 * state and not an error. A failed request rejects, so the caller reports it and the checks stay `unknown`.
 */
import { resourceIdOfType, type AnatomyKind, type AnatomyReadingsByKind, type AnatomyText } from '@builderforce/creation-canvas-contract';
import { I18N_NODE_KIND_SLUG } from '@/domains/workflow/domain/stepCatalog';
import { ApiRequestError } from '@/lib/apiClient';
import { workflowDefinitions, type WorkflowNodeKind } from '@/lib/builderforceApi';
import { readPipeline } from '@/lib/founderOpsApi';
import { campaignBlockers, growthApi } from '@/lib/growthApi';
import { mailboxApi } from '@/lib/mailboxApi';
import { fetchRuns } from '@/lib/qa/api';
import { socialApi } from '@/lib/socialApi';
import { pipelineReadings } from './boardReadings';

/** The most runs one plan lists. The rest are in the project's test library. */
const MAX_RUNS = 50;

export interface AnatomyLoadContext {
  /** The project the board belongs to, when it has one. */
  readonly projectId: number | null;
}

/** The port a kind's loader fills. `data` is the card's own. */
export type AnatomyLoader<K extends AnatomyKind> =
  (data: Readonly<Record<string, unknown>>, context: AnatomyLoadContext) => Promise<AnatomyReadingsByKind[K] | null>;

/** A server record's numeric id as the card stores it, or null when the card is not bound to one. */
function recordId(value: unknown): number | null {
  const id = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof id === 'number' && Number.isInteger(id) && id > 0 ? id : null;
}

/** A campaign that was deleted is a card bound to nothing, which is a state. Every other refusal is a failure. */
const campaignById = (id: number) => growthApi.getCampaign(id).then(({ campaign }) => campaign, (error: unknown) => {
  if (error instanceof ApiRequestError && error.status === 404) return null;
  throw error;
});

const emailCampaign: AnatomyLoader<'emailCampaign'> = async (data) => {
  const id = recordId(data.campaignId);
  if (id === null) return null;
  const [campaign, { senders }, { audiences }, { connections }] = await Promise.all([
    campaignById(id), growthApi.listSenders(), growthApi.listAudiences(), mailboxApi.listConnections(),
  ]);
  if (!campaign) return null;
  const { startedAt, sent, failed, opened, clicked } = campaign;
  return { live: { startedAt, sent, failed, opened, clicked, blockers: campaignBlockers(campaign, senders, audiences, connections) } };
};

const socialCampaign: AnatomyLoader<'socialCampaign'> = async (data) => {
  const id = recordId(data.campaignId);
  if (id === null) return null;
  const { campaign } = await socialApi.getCampaign(id);
  return {
    live: {
      posts: campaign.posts.map(({ id: postId, network, accountName, status, uploadPercent, error }) =>
        ({ id: postId, network, accountName, status, uploadPercent, error })),
      blockers: campaign.blockers,
    },
  };
};

const stepKindName = (kind: WorkflowNodeKind): AnatomyText => {
  const slug = I18N_NODE_KIND_SLUG[kind];
  return slug ? { key: `evermindBuild.nodeKind.${slug}.label` } : { literal: kind };
};

const workflow: AnatomyLoader<'workflow'> = async (data) => {
  const id = resourceIdOfType(data.resourceId, 'workflow');
  if (!id) return null;
  const { definition } = await workflowDefinitions.get(id);
  return {
    live: {
      definition: {
        nodes: definition.nodes.map((step) => ({ id: step.id, label: step.label, kindName: stepKindName(step.kind) })),
        edges: definition.edges.map(({ id: edgeId, source, target }) => ({ id: edgeId, source, target })),
      },
    },
  };
};

const salesPipeline: AnatomyLoader<'salesPipeline'> = async (data) => {
  const cards = Array.isArray(data.cards) ? data.cards as { dealId?: unknown }[] : [];
  // Deals somebody typed onto the card have no record to read. The card is all there is.
  if (cards.length && !cards.some((card) => recordId(card?.dealId) !== null)) return null;
  const { stages, lanes, cards: deals } = await readPipeline({ family: 'sales' });
  return pipelineReadings({ stages, swimlanes: lanes, cards: deals });
};

const sameAddress = (a: string, b: string) => a.trim().replace(/\/+$/, '').toLowerCase() === b.trim().replace(/\/+$/, '').toLowerCase();

const testPlan: AnatomyLoader<'testPlan'> = async (data, { projectId }) => {
  const targetUrl = typeof data.targetUrl === 'string' ? data.targetUrl.trim() : '';
  if (!targetUrl || projectId === null) return null;
  const { runs } = await fetchRuns(projectId);
  return {
    live: {
      runs: runs.filter((run) => run.targetUrl && sameAddress(run.targetUrl, targetUrl)).slice(0, MAX_RUNS)
        .map(({ id, testName, status }) => ({ id, testName, status })),
    },
  };
};

/** One row per kind that has a server half. */
export const ANATOMY_LOADERS: { readonly [K in AnatomyKind]?: AnatomyLoader<K> } = {
  emailCampaign, socialCampaign, workflow, salesPipeline, testPlan,
};
