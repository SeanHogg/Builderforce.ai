import { reportCaughtError } from '../../application/observability/caughtErrorReporter';
import { detectBlueprintForProject } from '../../application/blueprint/detectBlueprintForProject';
import { resolveRepoLinks } from '../../application/contributors/activityIngest';
/**
 * GitHub webhook handler — /api/webhooks/github
 *
 * Four jobs, keyed off X-GitHub-Event:
 *   - CI/deploy events → feed build/deploy results back to the cloud execution
 *     (and auto-fix on failure).
 *   - push / pull_request / pull_request_review → INGEST engineering activity into
 *     activity_events (the producer side of the consolidation surface): commits,
 *     PRs, reviews — attributed to a contributor (auto-created on first sight) and a
 *     project (via the connected repo). Issues are ingested inline below too.
 *   - code_scanning_alert / dependabot_alert → ingest GitHub's own security
 *     scanners into the SAME findings pipeline the Security agent uses, so a
 *     CodeQL/Dependabot hit becomes a SECURITY ticket on the board. See
 *     application/security/githubAlerts.ts.
 *   - issues → auto-dispatch labelled/opened issues as BuilderForce Agents tasks.
 *
 * SETUP:
 *   1. In GitHub, create a webhook (App or repo level) pointing to:
 *        https://api.builderforce.ai/api/webhooks/github
 *      Content type: application/json
 *      Events: Pushes, Pull requests, Pull request reviews, Issues (+ CI events),
 *              Code scanning alerts, Dependabot alerts.
 *   2. Set the webhook secret, then:
 *        wrangler secret put GITHUB_WEBHOOK_SECRET
 *   3. Link the repo to a Builderforce project — either via project_repositories
 *      (Project → Repositories) or the project's sourceControlRepoFullName. The
 *      webhook resolves repo → tenant/project by that link for both ingest + dispatch.
 *
 * DISPATCH TRIGGER:
 *   An issue is dispatched as a task when:
 *     - action = "opened"   (all new issues)
 *     - action = "labeled"  AND the added label is one of DISPATCH_LABELS ("ai-task",
 *       "host", "ai"; the pre-rebrand product label is still accepted for existing repos)
 *
 * Each GitHub issue only creates one task (idempotent via githubIssueNumber + projectId unique check).
 */

import { Hono } from 'hono';
import { and, eq } from 'drizzle-orm';
import type { Env, HonoEnv } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { projects, tasks, agentHosts } from '../../infrastructure/database/schema';
import { verifyHmacSignature } from '../../application/workflow/verifySignature';
import type { RepoCiEvent } from '../../application/ci/ingestRepoCiEvent';
import { handleCiEventOutcome } from '../../application/ci/handleCiEventOutcome';
import { refreshGitHubPrExecutionMergeability } from '../../application/repos/refreshPrExecutionMergeability';
import { invalidateAcceptanceOnPush } from '../../application/validation/invalidateAcceptanceOnPush';
import { ciOutcomeDeps } from './ciOutcomeDeps';
import type { RuntimeService } from '../../application/runtime/RuntimeService';
import { ingestForRepo, type IngestEvent } from '../../application/contributors/activityIngest';
import { ALERT_EVENTS, ingestAlertWebhook } from '../../application/security/githubAlerts';
import { triggerOperation } from '../../application/operations/triggerOperation';
import { githubEventOperations } from '../../application/operations/githubEventOperations';
import { publishProjectStaffingChanged } from '../../application/swimlane/boardChangePublisher';
import {
  completeDeltaTicketsOnMerge,
  type DeltaMergeOutcome,
  type MergedPullRequestRef,
} from '../../application/delta/completeDeltaOnMerge';
import {
  completeDeltaTicketsOnPush,
  type DefaultBranchPushRef,
} from '../../application/delta/completeDeltaOnPush';

/** Labels that trigger auto-dispatch. Lower-cased for comparison. */
const DISPATCH_LABELS = new Set(['coderclaw', 'ai-task', 'host', 'ai']);

/** GitHub CI/deploy events we feed back to the originating cloud execution. */
const CI_EVENTS = new Set(['check_suite', 'check_run', 'workflow_run', 'deployment_status', 'status']);

/** Engineering-activity events we ingest into activity_events (the producer side
 *  of the consolidation surface): commits, PR lifecycle, reviews. Issues are
 *  ingested inline alongside the existing issue→task dispatch. */
const ACTIVITY_EVENTS = new Set(['push', 'pull_request', 'pull_request_review']);

// ── GitHub payload → normalized activity events ──────────────────────────────
// Loose accessors so a missing/odd field degrades to a skipped event, never a throw.
const g = (o: unknown, k: string): unknown => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined);
const gs = (o: unknown, k: string): string | null => { const v = g(o, k); return typeof v === 'string' ? v : null; };
const gn = (o: unknown, k: string): number | null => { const v = g(o, k); return typeof v === 'number' ? v : null; };

/** "owner/repo" + repo short name from a webhook payload's repository object. */
function repoNames(p: Record<string, unknown>): { full: string | null; short: string | null } {
  const repo = g(p, 'repository');
  return { full: gs(repo, 'full_name'), short: gs(repo, 'name') };
}

/** push → one 'commit' event per commit on a branch push (tag pushes skipped). */
export function commitEvents(p: Record<string, unknown>): IngestEvent[] {
  const ref = gs(p, 'ref');
  if (ref && !ref.startsWith('refs/heads/')) return [];
  const { full, short } = repoNames(p);
  const commits = Array.isArray(g(p, 'commits')) ? (g(p, 'commits') as Array<Record<string, unknown>>) : [];
  return commits.map((ci) => {
    const author = g(ci, 'author');
    const login = gs(author, 'username');
    const email = gs(author, 'email');
    const message = gs(ci, 'message') ?? '';
    return {
      eventType: 'commit',
      externalId: gs(ci, 'id'),                       // commit SHA
      contributorExternalId: login ?? email,          // GH login, else email
      authorDisplayName: gs(author, 'name'),
      authorEmail: email,
      repositoryName: short,
      repositoryFullName: full,
      title: (message.split('\n')[0] ?? '').slice(0, 500),
      url: gs(ci, 'url'),
      occurredAt: gs(ci, 'timestamp') ?? new Date().toISOString(),
    } satisfies IngestEvent;
  });
}

/**
 * The merged-PR facts the delta closer needs, or null when this payload is not a merge.
 * Pure and exported so the extraction is pinned by tests rather than by whichever
 * payload happened to be in front of the author — a webhook shape read wrong here
 * would silently stop closing tickets with no error anywhere.
 */
export function mergedPullRequestRef(p: Record<string, unknown>): MergedPullRequestRef | null {
  if (gs(p, 'action') !== 'closed') return null;
  const pr = g(p, 'pull_request');
  if (!pr || g(pr, 'merged') !== true) return null;
  const { full } = repoNames(p);
  if (!full) return null;
  const defaultBranch = gs(g(p, 'repository'), 'default_branch');
  return {
    repoFullName: full,
    number: gn(p, 'number') ?? gn(pr, 'number'),
    branchName: gs(g(pr, 'head'), 'ref'),
    provider: 'github',
    ...(defaultBranch ? { defaultBranch } : {}),
  };
}

/**
 * The push facts the delta closer needs, or null when the payload names no repo/ref.
 * The use case itself ignores any ref that is not the default branch.
 *
 * File lists: GitHub sends `added` / `modified` / `removed` per commit, but the payload
 * carries a bounded number of commits and a huge commit's lists can be truncated or absent.
 * A commit without all three arrays gets `files: null`, so it can only match a ticket by an
 * explicit reference in its message (rule a), never by file coverage (rule b). PURE.
 */
export function defaultBranchPushRef(p: Record<string, unknown>): DefaultBranchPushRef | null {
  const { full } = repoNames(p);
  const ref = gs(p, 'ref');
  if (!full || !ref) return null;
  const raw = Array.isArray(g(p, 'commits')) ? (g(p, 'commits') as unknown[]) : [];
  const strings = (v: unknown): string[] | null =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null;
  const commits = raw.flatMap((ci) => {
    const id = gs(ci, 'id');
    if (!id) return [];
    const added = strings(g(ci, 'added'));
    const modified = strings(g(ci, 'modified'));
    const removed = strings(g(ci, 'removed'));
    return [{
      id,
      timestamp: gs(ci, 'timestamp'),
      message: gs(ci, 'message') ?? '',
      files: added && modified && removed ? [...added, ...modified, ...removed] : null,
    }];
  });
  return { repoFullName: full, ref, defaultBranch: gs(g(p, 'repository'), 'default_branch'), after: gs(p, 'after'), commits };
}

/**
 * `pull_request` actions that create work a frequent sweep must act on SOON, and so may
 * open the cron work-gate (which wakes every frequent sweep and the Neon compute).
 *
 * The consumer that cares is `pr-merge`: a PR entering the queue (opened / reopened /
 * ready_for_review) and a PR leaving it (closed, merged or not — the next PR becomes
 * the head, and a merge moves the base it must be updated from). The other PR readers
 * gain nothing from a signal: `pr-ticket-reconciler` and `repo-delivery` run per repo on
 * their own interval and skip a repo that is not due, and `gh-actions-reconcile` follows
 * dispatched workflow runs, not PRs. Everything else — synchronize, edited, labeled,
 * assigned, review_requested, converted_to_draft — either creates no sweep work or is
 * followed by the CI event that does (a push's checks report through CI_EVENTS, whose verdict
 * signals through `handleCiEventOutcome` -> `signalMergeQueueOnCiResult`, scoped to a ticket PR
 * that is still open).
 */
const SWEEP_SIGNAL_PR_ACTIONS = new Set(['opened', 'reopened', 'ready_for_review', 'closed']);

export function pullRequestActionSignalsSweep(p: Record<string, unknown>): boolean {
  const action = gs(p, 'action');
  return action != null && SWEEP_SIGNAL_PR_ACTIONS.has(action);
}

/** pull_request → pr_opened / pr_merged / pr_closed (with merge cycle time). */
export function pullRequestEvents(p: Record<string, unknown>): IngestEvent[] {
  const action = gs(p, 'action');
  const pr = g(p, 'pull_request');
  if (!pr) return [];
  let eventType: IngestEvent['eventType'];
  if (action === 'opened' || action === 'reopened') eventType = 'pr_opened';
  else if (action === 'closed') eventType = g(pr, 'merged') ? 'pr_merged' : 'pr_closed';
  else return [];
  const { full, short } = repoNames(p);
  const user = g(pr, 'user');
  const createdAt = gs(pr, 'created_at');
  const mergedAt = gs(pr, 'merged_at');
  const occurredAt =
    (eventType === 'pr_opened' ? createdAt : (mergedAt ?? gs(pr, 'closed_at') ?? gs(pr, 'updated_at'))) ??
    new Date().toISOString();
  const cycleTimeHours =
    eventType === 'pr_merged' && mergedAt && createdAt
      ? Math.max(0, Math.round((new Date(mergedAt).getTime() - new Date(createdAt).getTime()) / 3_600_000))
      : null;
  const number = gn(p, 'number') ?? gn(pr, 'number');
  return [{
    eventType,
    externalId: number != null ? `pr-${number}` : null,
    contributorExternalId: gs(user, 'login'),
    authorDisplayName: gs(user, 'login'),
    authorAvatarUrl: gs(user, 'avatar_url'),
    repositoryName: short,
    repositoryFullName: full,
    title: gs(pr, 'title'),
    url: gs(pr, 'html_url'),
    linesAdded: gn(pr, 'additions'),
    linesRemoved: gn(pr, 'deletions'),
    filesChanged: gn(pr, 'changed_files'),
    cycleTimeHours,
    occurredAt,
  }];
}

/** pull_request_review (submitted) → pr_reviewed. */
export function reviewEvents(p: Record<string, unknown>): IngestEvent[] {
  if (gs(p, 'action') !== 'submitted') return [];
  const r = g(p, 'review');
  if (!r) return [];
  const { full, short } = repoNames(p);
  const user = g(r, 'user');
  const id = gn(r, 'id');
  const state = gs(r, 'state');
  return [{
    eventType: 'pr_reviewed',
    externalId: id != null ? `review-${id}` : null,
    contributorExternalId: gs(user, 'login'),
    authorDisplayName: gs(user, 'login'),
    authorAvatarUrl: gs(user, 'avatar_url'),
    repositoryName: short,
    repositoryFullName: full,
    title: state ? `Review: ${state}` : 'Review',
    url: gs(r, 'html_url'),
    occurredAt: gs(r, 'submitted_at') ?? new Date().toISOString(),
  }];
}

/** issues (opened/closed) → issue_created / issue_resolved. */
export function issueEvents(p: Record<string, unknown>): IngestEvent[] {
  const action = gs(p, 'action');
  const issue = g(p, 'issue');
  if (!issue) return [];
  let eventType: IngestEvent['eventType'];
  if (action === 'opened') eventType = 'issue_created';
  else if (action === 'closed') eventType = 'issue_resolved';
  else return [];
  const { full, short } = repoNames(p);
  const user = g(issue, 'user');
  const number = gn(issue, 'number');
  return [{
    eventType,
    externalId: number != null ? `issue-${number}` : null,
    contributorExternalId: gs(user, 'login'),
    authorDisplayName: gs(user, 'login'),
    authorAvatarUrl: gs(user, 'avatar_url'),
    repositoryName: short,
    repositoryFullName: full,
    title: gs(issue, 'title'),
    url: gs(issue, 'html_url'),
    occurredAt: (action === 'opened' ? gs(issue, 'created_at') : gs(issue, 'closed_at') ?? gs(issue, 'updated_at')) ?? new Date().toISOString(),
  }];
}

/** Ingest normalized GitHub events for the tenant that owns the repo. */
const ingestGithubActivity = (env: Env, db: Db, repoFullName: string, events: IngestEvent[]) =>
  ingestForRepo(env, db, 'github', repoFullName, events);

/** Map a provider conclusion/state to our normalized outcome. */
function toOutcome(s: string | null | undefined): RepoCiEvent['outcome'] {
  const v = (s ?? '').toLowerCase();
  if (v === 'success') return 'success';
  if (['failure', 'error', 'timed_out', 'cancelled', 'action_required', 'startup_failure'].includes(v)) return 'failure';
  if (!v) return null;
  return 'pending';
}

/** Normalize the assorted CI/deploy payloads to a single shape for correlation. */
function normalizeCiEvent(event: string, p: Record<string, unknown>): RepoCiEvent | null {
  const get = (o: unknown, k: string): unknown => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined);
  const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
  const num = (v: unknown): number | null => (typeof v === 'number' ? v : null);
  if (event === 'check_suite' || event === 'check_run') {
    const cs = (event === 'check_suite' ? p.check_suite : get(p.check_run, 'check_suite')) as Record<string, unknown> | undefined;
    const run = p.check_run as Record<string, unknown> | undefined;
    return { eventType: event, branch: str(get(cs, 'head_branch')), sha: str(get(cs, 'head_sha') ?? get(run, 'head_sha')),
      outcome: toOutcome(str(get(cs, 'conclusion') ?? get(run, 'conclusion'))), rawState: str(get(cs, 'conclusion') ?? get(run, 'conclusion')), targetUrl: str(get(run, 'html_url')), runId: null };
  }
  if (event === 'workflow_run') {
    const w = p.workflow_run as Record<string, unknown> | undefined;
    return { eventType: event, branch: str(get(w, 'head_branch')), sha: str(get(w, 'head_sha')),
      outcome: toOutcome(str(get(w, 'conclusion'))), rawState: str(get(w, 'conclusion') ?? get(w, 'status')), targetUrl: str(get(w, 'html_url')), runId: num(get(w, 'id')) };
  }
  if (event === 'deployment_status') {
    const dep = p.deployment as Record<string, unknown> | undefined;
    const ds = p.deployment_status as Record<string, unknown> | undefined;
    return { eventType: event, branch: str(get(dep, 'ref')), sha: str(get(dep, 'sha')),
      outcome: toOutcome(str(get(ds, 'state'))), rawState: str(get(ds, 'state')), targetUrl: str(get(ds, 'target_url') ?? get(ds, 'log_url')), runId: null };
  }
  if (event === 'status') {
    const branches = Array.isArray(p.branches) ? (p.branches as Array<Record<string, unknown>>) : [];
    return { eventType: event, branch: str(get(branches[0], 'name')), sha: str(p.sha),
      outcome: toOutcome(str(p.state)), rawState: str(p.state), targetUrl: str(p.target_url), runId: null };
  }
  return null;
}

interface GitHubIssuePayload {
  action: string;
  issue: {
    number: number;
    title: string;
    body: string | null;
    html_url: string;
    labels: Array<{ name: string }>;
    state: string;
    user: { login: string };
  };
  label?: { name: string };
  repository: {
    full_name: string;
    html_url: string;
  };
  installation?: { id: number };
}

export function createGitHubWebhookRoutes(db: Db, runtimeService: RuntimeService): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  /**
   * POST /github
   * GitHub posts here for subscribed events. Signature verification is required.
   * Body must be read as raw text and only parsed AFTER the signature verifies.
   */
  router.post('/github', async (c) => {
    const secret = c.env.GITHUB_WEBHOOK_SECRET;
    if (!secret) {
      // If not configured, acknowledge but skip processing
      return c.json({ received: true, processed: false, reason: 'GITHUB_WEBHOOK_SECRET not configured' });
    }

    const rawBody = await c.req.text();
    const sigHeader = c.req.header('X-Hub-Signature-256') ?? '';

    const valid = await verifyHmacSignature(rawBody, sigHeader, secret);
    if (!valid) {
      return c.json({ error: 'Invalid signature' }, 401);
    }

    const event = c.req.header('X-GitHub-Event');

    // CI/deploy feedback: correlate a build/deploy result back to the cloud
    // execution that pushed the `builderforce/task-<id>` branch and record it so
    // the run's Logs/Timeline show the outcome (the PR merge sweep merges by project settings).
    if (event && CI_EVENTS.has(event)) {
      let p: Record<string, unknown>;
      try { p = JSON.parse(rawBody) as Record<string, unknown>; } catch { return c.json({ error: 'Invalid JSON body' }, 400); }
      const norm = normalizeCiEvent(event, p);
      if (!norm) return c.json({ received: true, processed: false, reason: `event '${event}' not normalized` });
      // Post-ingest handling (dispatch, loop-guard telemetry, exhaustion, the merge-sweep wake-up)
      // is provider-independent — GitHub/GitLab/Bitbucket all go through this one helper.
      const res = await handleCiEventOutcome(ciOutcomeDeps(c, db, runtimeService), norm, 'github');
      void triggerOperation(c.env as Env, undefined, githubEventOperations(event));
      return c.json({ received: true, ...res, autoFix: res.autoFix ? { dispatched: res.autoFixDispatched, attempt: res.autoFix.attempt } : undefined });
    }

    // Engineering-activity ingestion: connecting a repo makes its commits / PRs /
    // reviews flow into activity_events, attributed to a contributor (auto-created
    // on first sight) and a project, for the consolidation + rollup surfaces.
    if (event && ACTIVITY_EVENTS.has(event)) {
      let p: Record<string, unknown>;
      try { p = JSON.parse(rawBody) as Record<string, unknown>; } catch { return c.json({ error: 'Invalid JSON body' }, 400); }
      const { full } = repoNames(p);
      if (!full) return c.json({ received: true, processed: false, reason: 'no repository in payload' });
      const events =
        event === 'push' ? commitEvents(p)
        : event === 'pull_request' ? pullRequestEvents(p)
        : reviewEvents(p);
      const out = await ingestGithubActivity(c.env as Env, db, full, events);
      if (!out) {
        return c.json({ received: true, processed: false, reason: `no project linked to repo '${full}'` });
      }

      // W5: re-detect the blueprint at the pushed commit. Best-effort and off the
      // response path: a repo with no linked credential is an expected miss, recorded
      // as a warning; only an unexpected throw is an error.
      if (event === 'push') {
        const commitSha = gs(p, 'after'); // The new head commit SHA (all zeros on a branch delete)
        if (commitSha && !/^0+$/.test(commitSha)) {
          c.executionCtx.waitUntil(
            (async () => {
              try {
                // Every tenant that links this repo gets its own blueprint, one at a time.
                for (const link of await resolveRepoLinks(db, full)) {
                  if (!link.projectId) continue;
                  const result = await detectBlueprintForProject(db, c.env as Env, { tenantId: link.tenantId, projectId: link.projectId, commitSha });
                  if (!result.ok) {
                    reportCaughtError(new Error(result.reason), {
                      source: 'presentation/routes/githubWebhookRoutes.ts',
                      operation: 'detectBlueprintOnPush',
                      level: 'warning',
                      context: { tenantId: link.tenantId, projectId: link.projectId, commitSha },
                    });
                  }
                }
              } catch (error) {
                reportCaughtError(error, {
                  source: 'presentation/routes/githubWebhookRoutes.ts',
                  operation: 'detectBlueprintOnPush',
                });
              }
            })()
          );
        }

        // A direct push to the DEFAULT branch (a person, another session, a later run) is
        // the third way a delta ticket's change ships — no PR, so the merge closer never
        // sees it. Off the response path; the use case ignores non-default refs itself.
        const pushed = defaultBranchPushRef(p);
        if (pushed && pushed.commits.length > 0) {
          c.executionCtx.waitUntil(
            completeDeltaTicketsOnPush(c.env as Env, db, pushed).then(
              (outcome) => {
                if (outcome.closed.length || outcome.heldForReview.length || outcome.ambiguous.length) {
                  console.info('[delta-push]', JSON.stringify({
                    repo: full, ref: pushed.ref, after: pushed.after ?? null,
                    closed: outcome.closed, heldForReview: outcome.heldForReview, ambiguous: outcome.ambiguous,
                  }));
                }
              },
              (error) => {
                reportCaughtError(error, {
                  source: 'presentation/routes/githubWebhookRoutes.ts',
                  operation: 'completeDeltaTicketsOnPush',
                  context: { repoFullName: full, ref: pushed.ref },
                });
              },
            ),
          );
        }
      }

      // PRD 23 §5.2: a push to a PR's branch moves its head, which invalidates any
      // Validator acceptance recorded against the old one (the slot reopens via the ledger).
      if (event === 'pull_request' && gs(p, 'action') === 'synchronize') {
        const pr = g(p, 'pull_request');
        const headSha = gs(g(pr, 'head'), 'sha');
        const prNumber = gn(p, 'number') ?? gn(pr, 'number');
        if (headSha && prNumber != null) {
          c.executionCtx.waitUntil(
            invalidateAcceptanceOnPush(c.env as Env, db, { repoFullName: full, prNumber, headSha }).catch((error) => {
              reportCaughtError(error, { source: 'presentation/routes/githubWebhookRoutes.ts', operation: 'invalidateAcceptanceOnPush' });
            }),
          );
        }
      }

      if (event === 'pull_request' && ['synchronize', 'edited', 'reopened', 'ready_for_review'].includes(gs(p, 'action') ?? '')) {
        const number = gn(p, 'number') ?? gn(g(p, 'pull_request'), 'number');
        if (number != null) {
          c.executionCtx.waitUntil(refreshGitHubPrExecutionMergeability(c.env as Env, db, full, number)
            .catch((error) => reportCaughtError(error, {
              source: 'presentation/routes/githubWebhookRoutes.ts', operation: 'refreshGitHubPrExecutionMergeability',
            })));
        }
      }

      // The event half of the repo and pull-request operations: this webhook is what runs them. A PR entering or leaving the
      // merge queue also runs the merge and conduct passes; labels and edits do not (see pullRequestActionSignalsSweep).
      void triggerOperation(c.env as Env, undefined, githubEventOperations(event, { mergeQueueAction: event === 'pull_request' && pullRequestActionSignalsSweep(p) }));
      // A MERGE is also the moment a delta ticket's change actually shipped. The run
      // that recorded the delta left the change on a branch and never saw this merge,
      // so without it the ticket stays in review forever — the second half of
      // "completes automatically once merged", the first half being the run's own
      // push-to-base path (`completeShippedTickets`). Fail-closed and awaited, so the
      // response says what it did rather than reporting a merge it silently ignored.
      let deltaTickets: DeltaMergeOutcome | undefined;
      if (event === 'pull_request') {
        const merged = mergedPullRequestRef(p);
        if (merged) {
          deltaTickets = await completeDeltaTicketsOnMerge(c.env as Env, db, merged).catch((error) => {
            reportCaughtError(error, { source: 'presentation/routes/githubWebhookRoutes.ts', operation: 'completeDeltaTicketsOnMerge' });
            return { completed: [], reason: 'delta completion failed — see the error report' };
          });
        }
      }
      return c.json({ received: true, processed: true, inserted: out.inserted, skipped: out.skipped, ...(deltaTickets ? { deltaTickets } : {}) });
    }

    // Security alerts: GitHub's own scanners (CodeQL / Dependabot) feed the SAME
    // findings pipeline as the Security agent, so a CodeQL hit lands on the board
    // as a SECURITY ticket instead of sitting in the GitHub UI untriaged.
    // Dedupe on repo + alert number lives in the ingest module (webhook redelivery
    // would otherwise mint duplicates — recordFinding has no idempotency key).
    if (event && ALERT_EVENTS.has(event)) {
      let p: Record<string, unknown>;
      try { p = JSON.parse(rawBody) as Record<string, unknown>; } catch { return c.json({ error: 'Invalid JSON body' }, 400); }
      const out = await ingestAlertWebhook(db, event, p);
      if (!out.ok) return c.json({ received: true, processed: false, reason: out.reason });
      return c.json({ received: true, processed: true, ingested: out.ingested, deduped: out.deduped, taskIds: out.taskIds });
    }

    if (event !== 'issues') {
      // Acknowledge non-issue events without processing
      return c.json({ received: true, processed: false, reason: `event '${event}' not handled` });
    }

    let payload: GitHubIssuePayload;
    try {
      payload = JSON.parse(rawBody) as GitHubIssuePayload;
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }

    const { action, issue, repository } = payload;

    // Ingest issue activity (opened → issue_created, closed → issue_resolved) for
    // the consolidation surface — independent of, and in addition to, task dispatch
    // below (which only fires for labelled/open issues). Best-effort: a no-link or
    // non-tracked action just yields zero events.
    try {
      const issuePayload = JSON.parse(rawBody) as Record<string, unknown>;
      await ingestGithubActivity(c.env as Env, db, repository.full_name, issueEvents(issuePayload));
    } catch (error) { /* activity ingest is best-effort; never block dispatch */ 
      reportCaughtError(error, { source: "presentation/routes/githubWebhookRoutes.ts", operation: "createGitHubWebhookRoutes" });
    }

    // Only dispatch on 'opened' or when a dispatch label is added
    const isOpen = action === 'opened';
    const isLabelDispatch =
      action === 'labeled' &&
      payload.label != null &&
      DISPATCH_LABELS.has(payload.label.name.toLowerCase());

    if (!isOpen && !isLabelDispatch) {
      return c.json({ received: true, processed: false, reason: `action '${action}' not dispatched` });
    }

    // Skip closed/merged issues
    if (issue.state !== 'open') {
      return c.json({ received: true, processed: false, reason: 'issue is not open' });
    }

    // Find the project linked to this repo
    const [project] = await db
      .select({ id: projects.id, tenantId: projects.tenantId })
      .from(projects)
      .where(eq(projects.sourceControlRepoFullName, repository.full_name))
      .limit(1);

    if (!project) {
      return c.json({
        received: true,
        processed: false,
        reason: `no project linked to repo '${repository.full_name}'`,
      });
    }

    // Idempotency: skip if a task for this issue already exists in this project
    const [existing] = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(
        and(
          eq(tasks.projectId, project.id),
          eq(tasks.githubIssueNumber, issue.number),
        ),
      )
      .limit(1);

    if (existing) {
      return c.json({ received: true, processed: false, reason: 'task already exists for this issue' });
    }

    // Find the tenant's default agentHost for auto-assignment (optional)
    const [tenantRow] = await db
      .select({ defaultAgentHostId: agentHosts.id })
      .from(agentHosts)
      .where(
        and(
          eq(agentHosts.tenantId, project.tenantId),
          eq(agentHosts.status, 'active'),
        ),
      )
      .limit(1);

    const assignedAgentHostId = tenantRow?.defaultAgentHostId ?? null;

    // Build task key: GH-<repo>-<number> (truncated)
    const repoSlug = repository.full_name.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 30);
    const taskKey = `GH-${repoSlug}-${issue.number}`;

    // Build description from issue body + metadata
    const body = issue.body?.trim() ?? '';
    const description = [
      `**GitHub Issue:** [#${issue.number}](${issue.html_url})`,
      `**Opened by:** @${issue.user.login}`,
      `**Repository:** ${repository.full_name}`,
      '',
      body || '_No description provided._',
    ].join('\n');

    const [inserted] = await db
      .insert(tasks)
      .values({
        projectId: project.id,
        key: taskKey,
        title: issue.title,
        description,
        status: assignedAgentHostId ? 'ready' : 'backlog',
        priority: 'medium',
        githubIssueNumber: issue.number,
        githubIssueUrl: issue.html_url,
        assignedAgentHostId,
      })
      .returning({ id: tasks.id, key: tasks.key });

    if (assignedAgentHostId) await publishProjectStaffingChanged(c.env as Env, project.tenantId, project.id);

    return c.json({
      received: true,
      processed: true,
      taskId: inserted?.id,
      taskKey: inserted?.key,
      assignedAgentHostId,
    }, 201);
  });

  return router;
}
