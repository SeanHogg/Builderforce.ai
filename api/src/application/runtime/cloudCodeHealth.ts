import { eq } from 'drizzle-orm';
import type { FinishPorts } from '@builderforce/agent-run';
import {
  clampFixRounds, createCodeHealthStop, DELTA_CONFIG_PATH, FIX_ROUNDS_SETTING, DEFAULT_REGISTRIES,
  staticSessionDelta, withOverrides,
} from '@builderforce/run-delta';
import { cloudRunId } from '../../domain/execution/cloudRunId';
import { parseJsonObject } from '../../domain/shared/json';
import type { Db } from '../../infrastructure/database/connection';
import { tenants } from '../../infrastructure/database/schema';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { TicketRepoContext } from '../repos/commitFileAsPendingChange';
import { readRepoFile, type RepoReadContext } from '../repos/readRepoContents';
import type { CloudRunRefs } from './cloudAdapterPorts';

interface CloudCodeHealthDeps {
  db: Db;
  run: CloudRunRefs;
  repoCtx: TicketRepoContext;
  baseRef: string;
}

async function readSide(ctx: RepoReadContext, path: string): Promise<string | null> {
  const result = await readRepoFile(ctx, path);
  if (result.ok && !result.truncated) return result.content;
  if (!result.ok && result.reason.startsWith('file not found on ')) return null;
  throw new Error('Code health could not read a complete repository file.');
}

async function readMaxRounds(db: Db, tenantId: number): Promise<number> {
  const [row] = await db.select({ settings: tenants.settings }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  return clampFixRounds(parseJsonObject<Record<string, unknown>>(row?.settings)[FIX_ROUNDS_SETTING]);
}

/** Bind the repository and tenant ports to the shared stop policy. */
export function cloudCodeHealth({ db, run, repoCtx, baseRef }: CloudCodeHealthDeps): NonNullable<FinishPorts['codeHealth']> {
  const before = { ...repoCtx, ref: baseRef };
  const after = { ...repoCtx, ref: repoCtx.branch };
  const onError = (error: unknown) => reportCaughtError(error, {
    source: 'application/runtime/cloudCodeHealth.ts', operation: 'measure',
    context: { executionId: run.executionId },
  });
  let settings: Promise<number> | undefined;
  let overrides: Promise<typeof DEFAULT_REGISTRIES> | undefined;
  const stop = createCodeHealthStop({
    maxRounds: () => (settings ??= readMaxRounds(db, run.tenantId).catch((error: unknown) => {
      onError(error);
      return clampFixRounds(undefined);
    })),
    root: () => repoCtx.repo,
    measure: async (paths, signal, budgetMs) => {
      const budget = AbortSignal.any([signal, AbortSignal.timeout(budgetMs)]);
      const fetchWithinBudget: typeof fetch = (input, init) => fetch(input, { ...init, signal: budget });
      const read = (side: RepoReadContext, path: string) => readSide({ ...side, fetch: fetchWithinBudget }, path);
      const registry = overrides ??= read(before, DELTA_CONFIG_PATH)
        .then((config) => withOverrides(DEFAULT_REGISTRIES, parseJsonObject(config)).registries)
        .catch((error: unknown) => { onError(error); return DEFAULT_REGISTRIES; });
      return staticSessionDelta(paths, { before: (path) => read(before, path), after: (path) => read(after, path) }, budget, {
        registries: await registry, runId: cloudRunId(run.executionId),
      });
    },
    onError,
  });
  return async (ctx) => {
    const roundsSpent = ctx.state.finish.codeHealthRounds ?? 0;
    const prompt = await stop({ codeChanged: true, touchedFiles: ctx.state.writtenPaths ?? [], roundsSpent });
    if (prompt) ctx.state.finish.codeHealthRounds = roundsSpent + 1;
    return prompt;
  };
}
