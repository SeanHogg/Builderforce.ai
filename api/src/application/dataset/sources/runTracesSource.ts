/**
 * `run-traces` — the tenant's scored agent runs as a dataset: today's SFT export
 * (`trainingDataset.buildSftDataset`, the same rows `GET /api/dataset/sft` serves) converted to
 * `DatasetRow`, grouped by run so one execution never straddles the split.
 */
import { sftToDatasetRows, type DatasetFilter } from '../trainingDataset';
import { optionText, type DatasetSourceEntry } from './datasetSource';

function numberOption(options: Record<string, unknown>, key: string): number | undefined {
  const value = options[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function runTracesFilter(options: Record<string, unknown>): DatasetFilter {
  return {
    actionType: optionText(options, 'actionType') ?? undefined,
    minScore: numberOption(options, 'minScore'),
    requireMerged: options.requireMerged === true,
    requireCiGreen: options.requireCiGreen === true,
    limit: numberOption(options, 'limit'),
  };
}

export const runTracesSource: DatasetSourceEntry = {
  id: 'run-traces',
  reservesRow: false,
  async collect(input, ports) {
    const filter = runTracesFilter(input.options);
    const records = await ports.runTraces.sft(input.tenantId, filter);
    const rows = sftToDatasetRows(records);
    if (rows.length === 0) return { ok: false, code: 'empty', error: 'No scored run traces match this filter yet' };
    return {
      ok: true,
      sourceItems: records.length,
      rows,
      meta: {
        name: input.name?.trim() || 'Run traces',
        capabilityPrompt: `Distilled from scored agent runs${filter.actionType ? ` (${filter.actionType})` : ''}`,
      },
    };
  },
};
