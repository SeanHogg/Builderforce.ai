/**
 * MEM-08 — the pure rules of failure learning: WHEN a closed failure (a resolved incident, or
 * an execution failure a later VERIFIED run remediated) may become a learning candidate,
 * under WHICH key, and the statement a reviewer approves.
 *
 *   - Only a RESOLVED failure with a remediation is queued: an incident needs a resolution or
 *     remediation tasks filed from its RCA; an execution failure needs the verified run that
 *     fixed it. An unresolved failure teaches nothing yet.
 *   - The key is the failure's own id (`incidentLearningMemoryKey` / the failed execution's
 *     `executionFailureLearningMemoryKey`): a replayed close finds it.
 *   - The statement carries its provenance — the incident and its RCA and remediation tasks,
 *     or the failed execution and the execution that remediated it — so a recall of the
 *     published learning can be traced back.
 *   - Every free-text part goes through the caller's redactor (credentials, then tenant-private
 *     data) before it is rendered: the domain names WHAT is redacted, the redactor HOW.
 *
 * No I/O here: `application/incident/incidentLearning.ts` and
 * `application/runOutcomes/executionFailureLearning.ts` queue the record.
 */
import { executionFailureLearningMemoryKey, incidentLearningMemoryKey } from '@builderforce/agent-tools';

export type PrivateTerms = ReadonlyArray<string | null | undefined>;

/** Credentials, then tenant-private data → placeholders. Supplied by the caller. */
export type LearningRedactor = (text: string, privateTerms: PrivateTerms) => string;

/** A closed failure, as the learning queue reads it. */
export interface FailureClosure {
  kind: 'incident' | 'execution-failure';
  /** The incident id, or the FAILED execution's id. */
  failureId: string;
  /** `resolved` once the failure is closed; anything else is still open. */
  status: string;
  /** The incident's title, or the task the execution ran. */
  title: string;
  severity?: string | null;
  affectedSystem?: string | null;
  /** The incident's root cause, or the failed execution's error message. */
  rootCause: string | null;
  whatWentWrong?: string | null;
  /** The remediation that resolved it. */
  resolution?: string | null;
  /** Remediation tasks filed from the RCA. */
  remediationTaskIds?: readonly number[];
  /** The VERIFIED execution that remediated an execution failure. */
  remediationExecutionId?: number | null;
  /** The published RCA (`/knowledge/documents/<id>`), an in-app path. */
  postmortemUrl?: string | null;
  /** True when the incident had no project and its lesson goes to the workspace's anchor project. */
  tenantWide?: boolean;
  /** Tenant-private strings to scrub verbatim (reporter, help-desk reference, external URL). */
  privateTerms?: PrivateTerms;
}

export type FailureLearningSkip = 'unresolved' | 'no-remediation' | 'no-key';

export type FailureLearningDecision = { queue: true; factKey: string } | { queue: false; reason: FailureLearningSkip };

/** Each statement part's stored bound. */
const MAX_PART_CHARS = 600;

function remediated(closure: FailureClosure): boolean {
  if (closure.kind === 'execution-failure') return closure.remediationExecutionId != null;
  return !!closure.resolution?.trim() || (closure.remediationTaskIds?.length ?? 0) > 0;
}

/** Whether this closure may be queued for review, and its key when it may. */
export function failureLearningDecision(closure: FailureClosure): FailureLearningDecision {
  if (closure.status !== 'resolved') return { queue: false, reason: 'unresolved' };
  if (!remediated(closure)) return { queue: false, reason: 'no-remediation' };
  const factKey = closure.kind === 'incident'
    ? incidentLearningMemoryKey(closure.failureId)
    : executionFailureLearningMemoryKey(closure.failureId);
  return factKey ? { queue: true, factKey } : { queue: false, reason: 'no-key' };
}

/** The provenance line a recall traces the learning back by. */
function provenance(closure: FailureClosure, tasks: string): string {
  if (closure.kind === 'execution-failure') {
    return `[execution=${closure.failureId} remediation=execution:${closure.remediationExecutionId}]`;
  }
  const rca = closure.postmortemUrl?.startsWith('/') ? ` rca=${closure.postmortemUrl}` : '';
  return `[incident=${closure.failureId}${rca}${tasks ? ` remediation=${tasks}` : ''}]`;
}

/** The statement a reviewer approves and a recall returns: lesson, remediation, provenance. */
export function renderFailureLearning(closure: FailureClosure, redact: LearningRedactor): string {
  const terms = closure.privateTerms ?? [];
  const clean = (s: string | null | undefined): string => (s?.trim() ? redact(s.trim(), terms).slice(0, MAX_PART_CHARS) : '');
  const system = clean(closure.affectedSystem);
  const tasks = (closure.remediationTaskIds ?? []).map((id) => `#${id}`).join(', ');
  const cause = clean(closure.rootCause);
  const wrong = clean(closure.whatWentWrong);
  const resolution = clean(closure.resolution);
  const incident = closure.kind === 'incident';
  const lines = incident
    ? [
        // Said when it is true: a lesson recalled in a project it did not happen in must not read as if it did.
        closure.tenantWide ? 'Workspace-wide incident (not attributed to any one project).' : '',
        `Incident lesson: ${clean(closure.title)} (${closure.severity ?? 'unrated'}${system ? `, ${system}` : ''}).`,
        cause ? `Root cause: ${cause}.` : '',
      ]
    : [
        `Execution failure lesson: a run of "${clean(closure.title)}" failed before a verified run completed it.`,
        cause ? `Failure: ${cause}.` : '',
      ];
  lines.push(
    wrong ? `What went wrong: ${wrong}.` : '',
    resolution ? `Remediation: ${resolution}.` : '',
    tasks ? `Remediation tasks: ${tasks}.` : '',
    incident
      ? `Avoid repeating the cause above when working on ${system || 'this system'}.`
      : `Remediated by verified execution ${closure.remediationExecutionId}; avoid repeating the failure above.`,
    provenance(closure, tasks),
  );
  return lines.filter(Boolean).join('\n');
}
