/**
 * The models that ACTUALLY served a run's turns, read off its cell (never what was requested: under auto routing the request names no
 * model). A reviewer spawned from this run excludes them so the review is a second opinion (Agent Flow, `clients/vscode/src/agents`).
 * Read-only: a run with no cell has served nothing.
 */
import { cells } from './runCells';
import type { RunKey } from './runTypes';

/** The distinct models that served the run's turns so far: the one that made its code changes, the authors, the last to serve a call. */
export function servedModelsOf(key: RunKey): string[] {
  const c = cells.get(key);
  if (!c) return [];
  // `authorModels` is the primary record (every model that wrote files); the rest cover turns that wrote nothing.
  const models = [...c.authorModels, c.codeModel, c.runUsage.model, c.lastServedModel];
  return [...new Set(models.filter((model): model is string => typeof model === 'string' && model.length > 0))];
}
