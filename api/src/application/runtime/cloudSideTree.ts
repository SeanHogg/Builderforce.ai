/**
 * The cloud's side of the ONE duplicates measurement (`@builderforce/agent-tools/run-delta` `duplicatesAnalyze`): the BEFORE (the run's
 * base ref) and AFTER (its branch) sides, each read from ONE tarball (`fetchRepoTarball`, untarred by the shared
 * `tarballFiles`) and measured by run-delta's analyzer.
 *
 * The host only BINDS ports. It never decides which files are candidates (`isDuplicateCandidatePath`, run-delta's) or which
 * directories are measured (`duplicateScopes`, run-delta's): it extracts the directories it is handed, reading only the
 * files run-delta says are candidates, so a Worker never holds a whole repository.
 *
 * Worker limits:
 *   - the tarball is filtered to the scoped dirs WHILE it streams (an unwanted entry is skipped, never buffered);
 *   - ONE analyzer result per side per commit sha per scope is cached (`dup:<version>:<sha>:<hash of dirs>`, `getOrSetCached`), so
 *     the unchanged BEFORE side and every repeated round cost nothing, and a run re-measures a sha at most once;
 *   - the two sides are measured ONE AFTER THE OTHER (never two 24 MB trees alive at once), sharing ONE in-memory fingerprint
 *     cache per run (`memoryFingerprintCache`, so a file unchanged between sides or rounds is fingerprinted once);
 *   - a file past run-delta's size cap is skipped INSIDE `duplicatesAnalyze` (no cloud-only limit here);
 *   - a side that hit the size cap is `failed` / `truncated`, never `ok` over a partial tree;
 *   - no tree-sitter grammars load here, so the cloud measures JS/TS only, and its results say so (`languages: ['js']`).
 */

import {
  ANALYZER_TOOLS, DUPLICATES_VERSION, duplicatesAnalyze, isDuplicateCandidatePath, isScopeManifestPath, memoryFingerprintCache,
  type AnalyzerResult, type DeltaPorts, type ParseProgram, type SideTree,
} from '@builderforce/agent-tools/run-delta';
import { fnv1a64Hex } from '@builderforce/code/hash';
import { getOrSetCached, type CacheEnv } from '../../infrastructure/cache/readThroughCache';
import { fetchRepoTarball, listRepoTree, resolveRepoCommitSha, type RepoReadContext } from '../repos/readRepoContents';
import { tarballFiles } from '../repos/tarballFiles';

type Side = 'before' | 'after';
type AnalyzePort = NonNullable<DeltaPorts['analyze']>;

/** Everything one side keeps; past it the side is truncated and its result is `failed` / `truncated`. */
const MAX_TOTAL_BYTES = 24_000_000;
/** How long a stored result is reused (it is addressed by commit sha, so only the analyzer version ever invalidates it). */
const RESULT_TTL_SECONDS = 7 * 24 * 60 * 60;
/** Fingerprints one run keeps in memory (run-delta defaults to 4000, sized for the editor, not a 128 MB Worker). */
export const CLOUD_FINGERPRINT_CACHE_LIMIT = 800;

export interface CloudDuplicatesDeps {
  before: RepoReadContext;
  after: RepoReadContext;
  env: CacheEnv;
  /** The Worker's oxc binding (`oxcParse.ts`); a test injects the native one. */
  parse: ParseProgram;
  onError(error: unknown): void;
}

export interface CloudDuplicates {
  /** The package manifest paths (every ecosystem's, `isScopeManifestPath`) of the AFTER side (one tree listing, no tarball): what run-delta's `duplicateScopes` resolves against. */
  manifests(signal?: AbortSignal): Promise<string[]>;
  /** The analyze port over `dirs`: each side's result is cached once per commit sha and scope. */
  analyze(dirs: readonly string[], signal?: AbortSignal): AnalyzePort;
}

/** A side's candidate files under `dirs`, and whether the size cap cut the extraction short. */
interface SideFiles {
  files: Map<string, string>;
  truncated: boolean;
}

const underDir = (path: string, dir: string): boolean => dir === '' || path.startsWith(`${dir}/`);

const failed = (reason: string): AnalyzerResult =>
  ({ tool: ANALYZER_TOOLS.duplicates, version: DUPLICATES_VERSION, status: 'failed', reason, findings: [] });

/** A result as `side` reads it: the findings' evidence names the side that measured them (a cached result may come from the other). */
function onSide(result: AnalyzerResult, side: Side): AnalyzerResult {
  return { ...result, findings: result.findings.map((f) => ({ ...f, evidence: f.evidence.map((e) => ({ ...e, side })) })) };
}

/** Stream one side's tarball, keeping only the candidate files under `dirs` (bounded per file and in total). */
export async function loadSideFiles(
  ctx: RepoReadContext, sha: string, dirs: readonly string[], signal?: AbortSignal,
): Promise<SideFiles> {
  const tarball = await fetchRepoTarball(ctx, sha);
  if (!tarball.ok) throw new Error(`Code health could not read ${ctx.ref}: ${tarball.reason}`);
  const decoder = new TextDecoder();
  const out: SideFiles = { files: new Map(), truncated: false };
  let bytes = 0;
  for await (const entry of tarballFiles(tarball.body)) {
    signal?.throwIfAborted();
    if (!dirs.some((dir) => underDir(entry.path, dir)) || !isDuplicateCandidatePath(entry.path)) continue;
    if (bytes + entry.size > MAX_TOTAL_BYTES) {
      out.truncated = true;
      break;
    }
    const data = await entry.read();
    bytes += data.length;
    out.files.set(entry.path, decoder.decode(data));
  }
  return out;
}

/** Thrown out of a cache loader so a result that is not `ok` is returned but never stored. */
class NotCached extends Error {
  constructor(readonly result: AnalyzerResult) { super(result.reason ?? result.status); }
}

/** The side tree over files already extracted (the side argument is ignored: it holds one side only). */
const treeOf = (files: ReadonlyMap<string, string>): SideTree => ({
  list: async (_side, dirs) => [...files.keys()].filter((path) => dirs.some((dir) => underDir(path, dir))),
  read: async (_side, path) => files.get(path) ?? null,
});

/** The cloud's duplicates measurement for one run: results are memoized per commit sha and scope for the run's life. */
export function createCloudDuplicates({ before, after, env, parse, onError }: CloudDuplicatesDeps): CloudDuplicates {
  const results = new Map<string, Promise<AnalyzerResult>>();
  /** Results measured past a file the parser rejected: never remembered. */
  const partial = new WeakSet<AnalyzerResult>();
  const manifestsBySha = new Map<string, Promise<string[]>>();
  // One fingerprint cache per RUN, shared by both sides and every round; small, because a Worker isolate is 128 MB.
  const cache = memoryFingerprintCache(CLOUD_FINGERPRINT_CACHE_LIMIT);
  // Extractions run one at a time: a Worker never holds two sides' files at once.
  let turn: Promise<unknown> = Promise.resolve();
  const oneAtATime = <T>(work: () => Promise<T>): Promise<T> => {
    const run = turn.then(work, work);
    // The next extraction waits on this one settling EITHER way (`turn.then(work, work)`), and the caller that awaits
    // `run` reports a rejection through `onError`, so the chain needs no catch of its own that would drop the reason.
    turn = run;
    return run;
  };

  const within = (ctx: RepoReadContext, signal?: AbortSignal): RepoReadContext =>
    signal ? { ...ctx, fetch: (input, init) => (ctx.fetch ?? fetch)(input, { ...init, signal }) } : ctx;

  const shaOf = async (ctx: RepoReadContext): Promise<string> => {
    const sha = await resolveRepoCommitSha(ctx);
    if (!sha.ok) throw new Error(`Code health could not resolve ${ctx.ref}: ${sha.reason}`);
    return sha.sha;
  };

  const measure = async (
    ctx: RepoReadContext, sha: string, side: Side, dirs: readonly string[], signal?: AbortSignal,
  ): Promise<AnalyzerResult> => {
    const key = `dup:${DUPLICATES_VERSION}:${sha}:${fnv1a64Hex(dirs.join(','))}`;
    try {
      return onSide(await getOrSetCached(env, key, () => oneAtATime(async () => {
        const loaded = await loadSideFiles(ctx, sha, dirs, signal);
        if (loaded.truncated) {
          onError(new Error(`Code health read only part of ${ctx.ref}: the scope is larger than ${MAX_TOTAL_BYTES} source bytes.`));
          throw new NotCached(failed('truncated'));
        }
        // A file the parser rejected is not measured (it contributes no units): a result with any such file is partial, so it is
        // reported every time and never stored (neither the 7-day KV entry nor this run's memo).
        let reported = false;
        const result = await duplicatesAnalyze(treeOf(loaded.files), {
          dirs, cache, parse, ...(signal ? { signal } : {}), onError: (error) => { reported = true; onError(error); },
        })(side, ANALYZER_TOOLS.duplicates);
        if (result.status !== 'ok') throw new NotCached(result);
        if (reported) { partial.add(result); throw new NotCached(result); }
        return result;
      }), { kvTtlSeconds: RESULT_TTL_SECONDS, l1TtlMs: 60_000 }), side);
    } catch (error) {
      if (error instanceof NotCached) return error.result;
      onError(error);
      return failed(signal?.aborted ? 'timeout' : 'analyzer-threw');
    }
  };

  return {
    async manifests(signal) {
      const ctx = within(after, signal);
      try {
        const sha = await shaOf(ctx);
        let listed = manifestsBySha.get(sha);
        if (!listed) {
          listed = listRepoTree({ ...ctx, ref: sha }).then((tree) => {
            if (!tree.ok) throw new Error(`Code health could not list ${after.ref}: ${tree.reason}`);
            if (tree.truncated) onError(new Error(`Code health listed only part of ${after.ref}: package scopes may be coarser.`));
            return tree.paths.filter(isScopeManifestPath);
          });
          manifestsBySha.set(sha, listed);
          listed.catch(() => manifestsBySha.delete(sha));
        }
        return await listed;
      } catch (error) {
        onError(error);
        return [];
      }
    },
    analyze(dirs, signal) {
      return async (side, tool) => {
        if (tool !== ANALYZER_TOOLS.duplicates) return { tool, version: '', status: 'skipped', reason: 'not-bound', findings: [] };
        const ctx = within(side === 'before' ? before : after, signal);
        let sha: string;
        try {
          sha = await shaOf(ctx);
        } catch (error) {
          onError(error);
          return failed(signal?.aborted ? 'timeout' : 'analyzer-threw');
        }
        const key = `${sha}:${dirs.join(',')}`;
        let result = results.get(key);
        if (!result) {
          result = measure(ctx, sha, side, dirs, signal);
          results.set(key, result);
          // Only a measured side is remembered for the run: a failure (a budget that ran out) is asked again next time.
          void result.then((r) => { if (r.status !== 'ok' || partial.has(r)) results.delete(key); });
        }
        return onSide(await result, side);
      };
    },
  };
}
