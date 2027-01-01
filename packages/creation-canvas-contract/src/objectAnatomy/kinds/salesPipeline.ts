/** A sales pipeline: its stages in order, and the deals standing in each. The stages and deals are read by the pipeline model. */
import { boundedFlow, chain } from '../flow.js';
import { check, connectedPart, MAX_CHILDREN, partOfFields, stateOf } from '../parts.js';
import { literal, message, messageAt, quote } from '../text.js';
import type { AnatomyCheck, AnatomyInput, AnatomyText, ObjectAnatomy } from '../types.js';

type Input = AnatomyInput<'salesPipeline'>;

/** Stages the catalog names. A stage a team invented is shown in its own words. */
const NAMED_STAGES: ReadonlySet<string> = new Set([
  'closed', 'committed', 'diligence', 'meeting', 'passed', 'pitched', 'proposal', 'sourced', 'new', 'contacted', 'qualified', 'won', 'lost',
]);
const stageText = (stage: string): AnatomyText =>
  (NAMED_STAGES.has(stage) ? messageAt(`creationCanvas.node.pipelineStage.${stage}`) : literal(stage));

const stageId = (stage: string) => `stage:${stage}`;
const stagesOf = ({ readings }: Input) => [...new Map((readings?.stages ?? []).map((entry) => [entry.stage, entry])).values()];

function pricedChecks(input: Input): AnatomyCheck[] {
  const unpriced = stagesOf(input).filter((entry) => entry.unpriced > 0);
  if (!unpriced.length) return [check('priced', 'pass', { partId: 'deals' })];
  return unpriced.map((entry) => check(`priced:${entry.stage}`, 'fail', {
    partId: stageId(entry.stage), detail: messageAt('creationCanvas.node.pipelineUnpriced', { count: entry.unpriced }),
  }));
}

export const salesPipelineAnatomy: ObjectAnatomy<'salesPipeline'> = {
  parts(input) {
    const { object, board, readings } = input;
    const deals = readings?.deals;
    const stages = stagesOf(input);
    const standingIn = new Map<string, NonNullable<typeof deals>[number][]>(stages.map(({ stage }) => [stage, []]));
    for (const deal of deals ?? []) {
      const standing = standingIn.get(deal.stage);
      if (standing && standing.length < MAX_CHILDREN) standing.push(deal);
    }
    return [
      ...stages.map(({ stage, count }) => {
        const standing = standingIn.get(stage)!;
        return {
          id: stageId(stage), name: stageText(stage), icon: 'step' as const, filled: count > 0, edit: { field: 'stages' },
          detail: message('detail.deals', { count }),
          ...(standing.length ? {
            children: standing.map((deal) => ({
              id: `deal:${deal.id}`, name: quote(deal.title), icon: 'money' as const, filled: deal.priced,
              detail: message(deal.priced ? 'detail.priced' : 'detail.unpriced'),
            })),
          } : {}),
        };
      }),
      {
        id: 'deals', name: message('part.deals'), icon: 'money', filled: !!deals?.length,
        detail: deals ? message('detail.deals', { count: deals.length }) : message('detail.not_loaded'),
      },
      partOfFields(object, 'owner', 'sender', ['ownerUserId']),
      partOfFields(object, 'recommendations', 'list', ['recommendations', 'content']),
      ...connectedPart(object, board),
    ];
  },

  flow(input) {
    const stages = stagesOf(input);
    // How many deals stand in a stage is known. How many moved between two stages is not.
    return boundedFlow(
      stages.map(({ stage, count }) => ({
        id: stageId(stage), kind: 'participant', partId: stageId(stage),
        label: { join: 'items' as const, list: [stageText(stage), message('detail.deals', { count })] },
      })),
      chain(stages.map(({ stage }) => stageId(stage)), 'advance'),
    );
  },

  checks(input) {
    const deals = input.readings?.deals;
    const hasDeals = check('has_deals', stateOf(deals && deals.length > 0), { partId: 'deals' });
    // With no deals there is nothing to price.
    return deals?.length ? [hasDeals, ...pricedChecks(input)] : [hasDeals, check('priced', 'unknown', { partId: 'deals' })];
  },
};
