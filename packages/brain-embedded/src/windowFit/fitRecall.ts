import { formatEvermindMemoryBlock, type EvermindRecallResult } from '@seanhogg/builderforce-memory/evermind';
import { transcriptTokens } from '@seanhogg/builderforce-memory/working';
import { RECALL_TOKEN_BUDGET } from '@builderforce/agent-run';

type Items = EvermindRecallResult['items'];

/**
 * Take whole memories in the order returned by this project's search. The canonical
 * formatter owns sanitisation, tier labels and numbering. Measure the rendered text
 * including its instructions and framing. A long item need not crowd out a later fit.
 * The hand-off packer can impose a second, tighter limit in characters.
 */
export function fitRecall(items: Items, budget = RECALL_TOKEN_BUDGET, maxChars = Infinity) {
  const limit = Number.isFinite(budget) ? Math.min(RECALL_TOKEN_BUDGET, Math.floor(budget)) : 0;
  const selected: Items = [];
  let block = '';
  let blockTokens = 0;
  for (const item of items) {
    if (blockTokens >= limit || !(block.length < maxChars)) break;
    const candidate = formatEvermindMemoryBlock([...selected, item]);
    if (candidate.length <= block.length || candidate.length > maxChars) continue;
    const tokens = transcriptTokens([{ role: 'system', content: candidate }]);
    if (tokens > limit) continue;
    selected.push(item);
    block = candidate;
    blockTokens = tokens;
  }
  return { selected, block, blockTokens };
}
