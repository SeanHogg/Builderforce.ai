/**
 * The `fetching` stage of a repo analysis: sample ONE repository's evidence into
 * `repo_analysis_evidence`, and read the stored evidence back for the `analyzing` stage.
 *
 * Every write upserts on `(run_id, repo_id)`, so a retried tick never duplicates a row.
 */
import { and, eq } from 'drizzle-orm';
import { integrationCredentialSecret } from '../../application/integrations/integrationCredentialSecret';
import { estimateTokensFromText } from '../../application/llm/tokenUsage';
import { decryptCredentials } from '../../application/boardsync/drizzleStore';
import { WorkerSubrequestExhaustedError } from '../../application/llm/vendors/types';
import { createRepoSource, capContent, makeRepoFetch, readSourceFile, selectEvidence } from '../../application/repos/sources/RepoSource';
import { analysisPlanConfig } from '../../application/repoanalysis/analysisPlan';
import type { EvidenceBundle, RepoEvidence } from '../../application/repoanalysis/types';
import { integrationCredentials, projectRepositories, repoAnalysisEvidence } from '../database/schema';
import { scopedToTenant } from '../database/tenantScope';
import { safeJson, type AnalysisHost, type Cursor } from './analysisRunnerTypes';

const FILE_CONTENT_CAP = 8 * 1024; // chars per sampled file sent to the LLM

const emptyTreeSummary = (): RepoEvidence['treeSummary'] => ({ topDirs: [], fileCount: 0, totalBytes: 0, truncated: false });

export async function fetchRepoEvidence(host: AnalysisHost, cursor: Cursor, repoId: string): Promise<void> {
  const [repo] = await host.db
    .select()
    .from(projectRepositories)
    .where(and(eq(projectRepositories.id, repoId), eq(projectRepositories.tenantId, cursor.tenantId)));
  if (!repo) {
    await recordPartialEvidence(host, cursor, repoId);
    return;
  }

  const { token, username } = await resolveCredential(host, cursor.tenantId, repo.credentialId);
  const cfg = analysisPlanConfig(cursor.effectivePlan);
  const fetchFn = makeRepoFetch();

  try {
    const source = createRepoSource(
      repo.provider,
      { owner: repo.owner, repo: repo.repo, host: repo.host, token, username },
      fetchFn,
    );
    const branch = repo.defaultBranch || (await source.getDefaultBranch());
    const [languages, tree] = await Promise.all([
      source.getLanguages().catch(() => ({})),
      source.getTree(branch),
    ]);

    const picks = selectEvidence(tree.entries, {
      maxFiles: cfg.maxFilesPerRepo,
      maxTokens: cfg.evidenceTokensPerRepo,
    });
    const sampledFiles: RepoEvidence['sampledFiles'] = [];
    for (const p of picks) {
      // readSourceFile: a paged read that stopped short is truncated too, never sampled as whole.
      const read = await readSourceFile(source, p.path, branch);
      if (read == null) continue;
      sampledFiles.push({ path: p.path, ...capContent(read, FILE_CONTENT_CAP) });
    }
    const recentCommits = await source.listCommits(branch, 12).catch(() => []);

    const fileEntries = tree.entries.filter((e) => e.type === 'file');
    const topDirs = uniqueTopDirs(tree.entries);
    const totalBytes = fileEntries.reduce((n, e) => n + (e.bytes ?? 0), 0);

    await upsertEvidence(host, cursor, repoId, {
      provider: repo.provider,
      defaultBranch: branch,
      languages: JSON.stringify(languages),
      treeSummary: JSON.stringify({ topDirs, fileCount: fileEntries.length, totalBytes, truncated: tree.truncated }),
      sampledFiles: JSON.stringify(sampledFiles),
      commitSummary: JSON.stringify({ recent: recentCommits.map((c) => ({ message: c.message, date: c.date })) }),
      tokenEstimate: sampledFiles.reduce((n, f) => n + estimateTokensFromText(f.content), 0),
      status: sampledFiles.length > 0 ? 'complete' : 'partial',
    });
  } catch (err) {
    if (err instanceof WorkerSubrequestExhaustedError) throw err; // handled by alarm() backoff
    await recordPartialEvidence(host, cursor, repoId);
  }
}

async function resolveCredential(
  host: AnalysisHost,
  tenantId: number,
  credentialId: string | null,
): Promise<{ token: string; username: string | null }> {
  if (!credentialId) return { token: '', username: null };
  const [row] = await host.db
    .select()
    .from(integrationCredentials)
    .where(and(eq(integrationCredentials.id, credentialId), eq(integrationCredentials.tenantId, tenantId)));
  if (!row) return { token: '', username: null };
  const secret = integrationCredentialSecret(host.env);
  const creds = await decryptCredentials(row.credentialsEnc, row.iv, secret, tenantId);
  const token = String(creds?.accessToken ?? creds?.apiToken ?? creds?.token ?? '');
  const username = creds?.username ? String(creds.username) : creds?.email ? String(creds.email) : null;
  return { token, username };
}

/** Read the run's stored evidence back as the bundle the LLM stage consumes. */
export async function loadEvidenceBundle(host: AnalysisHost, cursor: Cursor): Promise<EvidenceBundle> {
  const rows = await host.db
    .select({
      provider: repoAnalysisEvidence.provider,
      defaultBranch: repoAnalysisEvidence.defaultBranch,
      languages: repoAnalysisEvidence.languages,
      treeSummary: repoAnalysisEvidence.treeSummary,
      sampledFiles: repoAnalysisEvidence.sampledFiles,
      commitSummary: repoAnalysisEvidence.commitSummary,
      owner: projectRepositories.owner,
      repo: projectRepositories.repo,
    })
    .from(repoAnalysisEvidence)
    .innerJoin(projectRepositories, eq(projectRepositories.id, repoAnalysisEvidence.repoId))
    .where(scopedToTenant(repoAnalysisEvidence, cursor.tenantId, eq(repoAnalysisEvidence.runId, cursor.runId)));

  const repos: RepoEvidence[] = rows.map((r) => {
    const tree = safeJson<RepoEvidence['treeSummary']>(r.treeSummary) ?? emptyTreeSummary();
    const commit = safeJson<{ recent?: { message: string; date: string }[] }>(r.commitSummary) ?? {};
    return {
      provider: r.provider ?? 'github',
      owner: r.owner,
      repo: r.repo,
      defaultBranch: r.defaultBranch ?? 'main',
      languages: safeJson<Record<string, number>>(r.languages) ?? {},
      treeSummary: tree,
      sampledFiles: safeJson<RepoEvidence['sampledFiles']>(r.sampledFiles) ?? [],
      recentCommits: commit.recent ?? [],
    };
  });
  return { projectName: cursor.projectName, repos };
}

async function upsertEvidence(
  host: AnalysisHost,
  cursor: Cursor,
  repoId: string,
  fields: {
    provider: string; defaultBranch: string; languages: string; treeSummary: string;
    sampledFiles: string; commitSummary: string; tokenEstimate: number; status: string;
  },
): Promise<void> {
  await host.db
    .insert(repoAnalysisEvidence)
    .values({
      tenantId: cursor.tenantId,
      segmentId: cursor.segmentId ?? undefined,
      runId: cursor.runId,
      repoId,
      ...fields,
    })
    .onConflictDoUpdate({
      target: [repoAnalysisEvidence.runId, repoAnalysisEvidence.repoId],
      set: fields,
    });
}

/** Record an empty ("partial") evidence row for a repo that could not be sampled, so the run can move on. */
export async function recordPartialEvidence(host: AnalysisHost, cursor: Cursor, repoId: string | undefined): Promise<void> {
  if (!repoId) return;
  const [repo] = await host.db
    .select({ provider: projectRepositories.provider })
    .from(projectRepositories)
    .where(scopedToTenant(projectRepositories, cursor.tenantId, eq(projectRepositories.id, repoId)));
  await upsertEvidence(host, cursor, repoId, {
    provider: repo?.provider ?? 'github',
    defaultBranch: '',
    languages: '{}',
    treeSummary: JSON.stringify(emptyTreeSummary()),
    sampledFiles: '[]',
    commitSummary: '{}',
    tokenEstimate: 0,
    status: 'partial',
  });
}

function uniqueTopDirs(entries: { path: string; type: 'file' | 'dir' }[]): string[] {
  const dirs = new Set<string>();
  for (const e of entries) {
    const seg = e.path.split('/')[0];
    if (seg && (e.type === 'dir' || e.path.includes('/'))) dirs.add(seg);
  }
  return [...dirs].sort().slice(0, 20);
}
