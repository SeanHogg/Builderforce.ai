import { eq } from 'drizzle-orm';
import type { FinishPorts } from '@builderforce/agent-run';
import { ENGINEERING_STANDARDS } from '@builderforce/agent-tools';
import {
  ANALYZER_TOOLS, clampFixRounds, createCodeHealthStop, DELTA_CONFIG_PATH, FIX_ROUNDS_SETTING, measuredDirs, DEFAULT_REGISTRIES,
  staticSessionDelta, withOverrides,
} from '@builderforce/agent-tools/run-delta';
import type { CacheEnv } from '../../infrastructure/cache/readThroughCache';
import { createCloudDuplicates } from './cloudSideTree';
import { oxcParse } from './oxcParse';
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
  /** The read-through cache bindings the per-side duplicates result is cached in. */
  env: CacheEnv;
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

/** The tenant's fix rounds, and whether the tenant SET them (a number present in its settings): an explicit number is a ceiling a consolidation never raises. */
export function fixRoundsOf(rawSettings: unknown): { rounds: number; explicit: boolean } {
  const value = parseJsonObject<Record<string, unknown>>(rawSettings)[FIX_ROUNDS_SETTING];
  return { rounds: clampFixRounds(value), explicit: typeof value === 'number' && Number.isFinite(value) };
}

async function readFixRounds(db: Db, tenantId: number): Promise<{ rounds: number; explicit: boolean }> {
  const [row] = await db.select({ settings: tenants.settings }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  return fixRoundsOf(row?.settings);
}

/** Bind the repository and tenant ports to the shared stop policy. */
export function cloudCodeHealth({ db, env, run, repoCtx, baseRef }: CloudCodeHealthDeps): NonNullable<FinishPorts['codeHealth']> {
  const before = { ...repoCtx, ref: baseRef };
  const after = { ...repoCtx, ref: repoCtx.branch };
  const onError = (error: unknown) => reportCaughtError(error, {
    source: 'application/runtime/cloudCodeHealth.ts', operation: 'measure',
    context: { executionId: run.executionId },
  });
  let settings: Promise<{ rounds: number; explicit: boolean }> | undefined;
  let explicitRounds = false;
  let overrides: Promise<typeof DEFAULT_REGISTRIES> | undefined;
  // The ONE duplicates measurement (run-delta), bound once per RUN: each side's result is memoized per commit sha and scope.
  const duplicates = createCloudDuplicates({ before, after, env, parse: oxcParse, onError });
  const stop = createCodeHealthStop({
    maxRounds: async () => {
      settings ??= readFixRounds(db, run.tenantId).catch((error: unknown) => {
        onError(error);
        return fixRoundsOf(undefined);
      });
      const { rounds, explicit } = await settings;
      explicitRounds = explicit;
      return rounds;
    },
    // Read after `maxRounds` (the stop awaits it first): a tenant that set a number has a ceiling a consolidation never raises.
    get explicitRounds() { return explicitRounds; },
    root: () => repoCtx.repo,
    standards: ENGINEERING_STANDARDS,
    measure: async (paths, signal, budgetMs, intent) => {
      const budget = AbortSignal.any([signal, AbortSignal.timeout(budgetMs)]);
      const fetchWithinBudget: typeof fetch = (input, init) => fetch(input, { ...init, signal: budget });
      const read = (side: RepoReadContext, path: string) => readSide({ ...side, fetch: fetchWithinBudget }, path);
      const registry = overrides ??= read(before, DELTA_CONFIG_PATH)
        .then((config) => withOverrides(DEFAULT_REGISTRIES, parseJsonObject(config)).registries)
        .catch((error: unknown) => { onError(error); return DEFAULT_REGISTRIES; });
      // The scope is run-delta's (`measuredDirs`), resolved against the repository's package.json paths this host lists.
      const manifests = await duplicates.manifests(budget);
      const dirs = measuredDirs(paths, manifests, intent);
      return staticSessionDelta(paths, { before: (path) => read(before, path), after: (path) => read(after, path) }, budget, {
        registries: await registry, runId: cloudRunId(run.executionId),
        analyze: duplicates.analyze(dirs, budget), analyzerTools: [ANALYZER_TOOLS.duplicates], named: intent.named,
      });
    },
    onError,
  });
  // The finish policy maps the run onto the stop's input (agent-run `policy/finish/codeHealth.ts`); the stop is the port.
  return stop;
}
