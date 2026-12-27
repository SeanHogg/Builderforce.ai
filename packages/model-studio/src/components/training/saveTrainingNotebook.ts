import type { ModelStudioClient, NotebookOutput } from '../../client';
import type { StudioFiles } from '../../host/ModelStudioHost';

/** Avoid saving an ordinary notebook from an older API that silently ignores the optimization query. */
function hasComparison(value: unknown): boolean {
  if (!value || typeof value !== 'object' || !('cells' in value) || !Array.isArray(value.cells)) return false;
  const ids = new Set(value.cells.filter(cell => cell?.cell_type === 'code').map(cell => cell.id));
  return ['bf-check-splits', 'bf-compare', 'bf-optimization-report'].every(id => ids.has(id));
}

/** Never persist the generated notebook in Studio state. It includes a scoped job token. */
export async function saveTrainingNotebook(
  client: Pick<ModelStudioClient, 'trainingNotebook'>, files: StudioFiles, jobId: string,
  outputs: readonly NotebookOutput[], optimization?: { active(): boolean; unavailable: string },
) {
  const res = optimization
    ? await client.trainingNotebook(jobId, outputs, { optimization: true })
    : await client.trainingNotebook(jobId, outputs);
  if (optimization && !hasComparison(await res.clone().json().catch(() => null))) {
    throw new Error(optimization.unavailable);
  }
  const blob = await res.blob();
  if (!optimization || optimization.active()) {
    await files.saveBlob(blob, files.filenameFromResponse(res, `training-${jobId}.ipynb`));
  }
}
