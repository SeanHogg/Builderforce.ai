import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * mergePullRequest — merge an OPEN pull request via the provider's PR-merge API,
 * server-side with the tenant's decrypted token. This is the "Approve & Merge"
 * action a human triggers in-product (the in-product replacement for clicking
 * "Merge" on GitHub).
 *
 * It closes the actual PR with a chosen merge method (squash | merge | rebase), so
 * the PR shows as merged and the branch history reflects the operator's choice. (The
 * raw branch merge the retired run auto-merge used is gone — PRD 48 §4.3.)
 *
 * GitHub, GitLab, Bitbucket Cloud and Bitbucket Server (self-hosted) are
 * implemented; other providers return a typed `unsupported` result so callers
 * degrade to "open the PR on the provider". Never throws.
 */
import { resolveRepoApiTarget } from './repoApiTarget';
import { resolvePrHeadSha } from './resolvePrHeadSha';
import { readJsonResponse } from '../shared/readJsonResponse';

export type MergeMethod = 'squash' | 'merge' | 'rebase';

export interface MergePrInput {
  provider: string;
  host: string | null;
  owner: string;
  repo: string;
  token: string;
  number: number;
  /** Merge strategy. Defaults to 'squash' (cleanest history for agent branches). */
  method?: MergeMethod;
  /** Optional commit title/message for the squash/merge commit. */
  commitTitle?: string;
  commitMessage?: string;
  /**
   * The head commit the caller VERIFIED (scanned, reviewed). The merge is refused with `head_moved` if
   * the PR's head is anything else - GitHub (`sha`) and GitLab (`sha`) enforce it natively; Bitbucket
   * has no such parameter, so the head is re-read immediately before the merge call.
   */
  expectedHeadSha?: string;
}

export type MergePrResult =
  | { ok: true; merged: boolean; sha: string | null }
  | { ok: false; code: 'unsupported' | 'not_mergeable' | 'conflict' | 'head_moved' | 'provider_error'; reason: string };

const VALID_METHODS: ReadonlySet<MergeMethod> = new Set(['squash', 'merge', 'rebase']);

/** Normalize an arbitrary string to a valid merge method, defaulting to squash. */
export function normalizeMergeMethod(v: unknown): MergeMethod {
  return typeof v === 'string' && VALID_METHODS.has(v as MergeMethod) ? (v as MergeMethod) : 'squash';
}

/**
 * GitHub reports several distinct merge blockers with the same HTTP 405 status.
 * Keep content conflicts separate from policy/review blockers: callers can repair
 * a conflict by sending the ticket agent back to the branch, while retrying a
 * branch-rule failure cannot make progress.
 */
export function isMergeConflictMessage(message: string): boolean {
  return /\bmerge conflicts?\b|\bhas conflicts?\b|\bconflicting files?\b|\bconflicts? must be resolved\b/i.test(message);
}

/** Build the provider-specific merge request (URL + method + body). Pure +
 *  exported so the per-provider request construction is unit-testable without a
 *  live API. Endpoints per each provider's documented PR-merge API. */
export function buildMergeRequest(input: MergePrInput): { url: string; method: 'PUT' | 'POST'; body: Record<string, unknown> } {
  const { flavor, ...api } = resolveRepoApiTarget(input);
  const method = normalizeMergeMethod(input.method);
  if (flavor === 'bitbucket-server') {
    // Server has no per-request strategy — the merge strategy is a repository
    // setting there — so `method` cannot be honoured and is deliberately dropped
    // rather than sent and silently ignored. `version=-1` means "current version".
    return {
      url: `${api.pullRequest(input.number)}/merge?version=-1`,
      method: 'POST',
      body: { ...(input.commitMessage ? { message: input.commitMessage } : {}) },
    };
  }
  if (flavor === 'gitlab') {
    // PUT /projects/:id/merge_requests/:iid/merge — `:id` is the URL-encoded
    // `owner/repo` path; GitLab squashes via a boolean (no rebase-on-merge here).
    return {
      url: `${api.pullRequest(input.number)}/merge`,
      method: 'PUT',
      body: {
        squash: method === 'squash',
        ...(input.expectedHeadSha ? { sha: input.expectedHeadSha } : {}),
        ...(input.commitMessage ? { merge_commit_message: input.commitMessage } : {}),
      },
    };
  }
  if (flavor === 'bitbucket-cloud') {
    // POST /repositories/:owner/:repo/pullrequests/:id/merge — strategy names
    // differ: squash→squash, merge→merge_commit, rebase→fast_forward (closest).
    const strategy = method === 'merge' ? 'merge_commit' : method === 'rebase' ? 'fast_forward' : 'squash';
    return {
      url: `${api.pullRequest(input.number)}/merge`,
      method: 'POST',
      body: {
        merge_strategy: strategy,
        ...(input.commitMessage ? { message: input.commitMessage } : {}),
      },
    };
  }
  // GitHub (default): PUT /repos/:owner/:repo/pulls/:n/merge.
  return {
    url: `${api.pullRequest(input.number)}/merge`,
    method: 'PUT',
    body: {
      merge_method: method,
      ...(input.expectedHeadSha ? { sha: input.expectedHeadSha } : {}),
      ...(input.commitTitle ? { commit_title: input.commitTitle } : {}),
      ...(input.commitMessage ? { commit_message: input.commitMessage } : {}),
    },
  };
}

/** Parse a provider's successful merge response into `{ merged, sha }`. */
function parseMergeSuccess(provider: string, body: unknown): { merged: boolean; sha: string | null } {
  const b = (body ?? {}) as Record<string, unknown>;
  if (provider === 'gitlab') {
    const sha = (b.merge_commit_sha ?? b.sha) as string | undefined;
    return { merged: b.state === 'merged' || !!sha, sha: sha ?? null };
  }
  if (provider === 'bitbucket') {
    // Cloud → `merge_commit.hash`; Server → `properties.mergeCommit.id`.
    const sha = (b.merge_commit as { hash?: string } | undefined)?.hash
      ?? (b.properties as { mergeCommit?: { id?: string } } | undefined)?.mergeCommit?.id;
    return { merged: b.state === 'MERGED' || !!sha, sha: sha ?? null };
  }
  return { merged: (b.merged as boolean) ?? true, sha: (b.sha as string) ?? null };
}

export async function mergePullRequest(input: MergePrInput): Promise<MergePrResult> {
  const SUPPORTED = new Set(['github', 'gitlab', 'bitbucket']);
  if (!SUPPORTED.has(input.provider)) {
    return { ok: false, code: 'unsupported', reason: `merge not implemented for provider '${input.provider}'` };
  }

  let req: { url: string; method: 'PUT' | 'POST'; body: Record<string, unknown> };
  try {
    req = buildMergeRequest(input);
  } catch (e) {
    // A provider with no mapped REST base at all.
    return { ok: false, code: 'unsupported', reason: e instanceof Error ? e.message : 'unsupported host' };
  }

  // Bitbucket (Cloud and Server) cannot be told which commit to merge: check the head right before.
  if (input.expectedHeadSha && input.provider === 'bitbucket') {
    const now = await resolvePrHeadSha(input);
    if (!now.ok) return { ok: false, code: 'provider_error', reason: `could not verify the head commit before merging: ${now.reason}` };
    if (now.sha !== input.expectedHeadSha.toLowerCase()) {
      return { ok: false, code: 'head_moved', reason: `the pull request head moved from ${input.expectedHeadSha.slice(0, 12)} to ${now.sha.slice(0, 12)} after it was checked` };
    }
  }

  const res = await fetch(req.url, {
    method: req.method,
    headers: {
      Authorization: `Bearer ${input.token}`,
      Accept: 'application/json',
      'User-Agent': 'BuilderForce-PR-Merge/1.0',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(req.body),
  }).catch(() => null);

  if (!res) return { ok: false, code: 'provider_error', reason: 'merge request failed (network)' };

  if (res.ok) {
    const body = await readJsonResponse(res);
    return { ok: true, ...parseMergeSuccess(input.provider, body) };
  }

  // Map the common "can't merge" statuses to actionable codes so the route
  // surfaces a 409 the UI can explain. GitHub 405 / GitLab 405-406 = not
  // mergeable; 409 (all) = head moved / conflict.
  const text = await res.text().catch(() => '');
  const providerMessage = extractProviderMessage(text);
  // The provider refused because the head is not the commit we verified (GitHub: "Head branch was
  // modified"; GitLab: "SHA does not match HEAD of source branch"). Not a conflict: the next sweep
  // re-scans the new head.
  if (input.expectedHeadSha && res.status === 409 && /head branch was modified|sha does not match|head.*(moved|changed)/i.test(providerMessage)) {
    return { ok: false, code: 'head_moved', reason: `the pull request head moved after it was checked${providerMessage ? `: ${providerMessage}` : ''}` };
  }
  if (
    res.status === 409
    || ([405, 406, 422].includes(res.status) && isMergeConflictMessage(providerMessage))
  ) {
    return {
      ok: false,
      code: 'conflict',
      reason: `merge conflict${providerMessage ? `: ${providerMessage}` : ''}`,
    };
  }
  if (res.status === 405 || res.status === 406) {
    const reason = input.provider === 'github'
      ? `GitHub could not merge this pull request${providerMessage ? `: ${providerMessage}` : ''}. Check for merge conflicts, draft status, required checks or reviews, branch rules or merge-queue requirements, and whether '${normalizeMergeMethod(input.method)}' merges are enabled. Open the pull request on GitHub for the exact blocker.`
      : `The pull request is not mergeable${providerMessage ? `: ${providerMessage}` : ''}. Check the provider for unresolved merge requirements.`;
    return { ok: false, code: 'not_mergeable', reason };
  }
  return { ok: false, code: 'provider_error', reason: `${input.provider} ${res.status}: ${text.slice(0, 200)}` };
}

/** Extract the useful provider error without leaking a raw JSON envelope to the UI. */
function extractProviderMessage(text: string): string {
  if (!text.trim()) return '';
  try {
    const body = JSON.parse(text) as { message?: unknown };
    if (typeof body.message === 'string') return body.message.trim().slice(0, 200);
  } catch (error) { /* non-JSON provider response */ 
    reportCaughtError(error, { source: "application/repos/mergePullRequest.ts", operation: "extractProviderMessage" });
  }
  return text.trim().slice(0, 200);
}
