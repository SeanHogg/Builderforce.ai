/**
 * What a SCHEDULED run reports (`{ status, detail }`, the board's `window.__BF_SCHEDULED_RUN__`) — the ONE pure reading of a
 * finished workforce, shared by the board's scheduled Play (`frontend/src/lib/workspace/scheduledPlay.ts`) and the session
 * container's agents plugin (`api/session-container/plugin/agentsPlugin.mjs`), so a wake reads the same wherever it ran.
 *
 * A failed assignment fails the run; a workforce still waiting for a person to accept its grants, or whose grants were
 * declined or could not start, is a blocked run — a grant review is accepted only through the owner's pre-approval
 * (`reviewUnattended`, `grantApproval.ts`), never on a person's behalf without one.
 */
export interface ScheduledRunReportShape {
  status: "succeeded" | "failed";
  detail: string;
}

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? "" : "s"}`;

/** What a finished workforce's assignments (and its grant review's state, when it has one) say about the run. */
export function workforceRunReport(input: { grants?: string | undefined; assignments: ReadonlyArray<{ status: string }> }): ScheduledRunReportShape {
  switch (input.grants) {
    case "pending":
      return { status: "failed", detail: "the workforce waits for a person to accept its grants; nothing ran" };
    case "declined":
      return { status: "failed", detail: "the workforce's grants were declined; nothing ran" };
    case "failed":
      return { status: "failed", detail: "the workforce could not start after its grants were accepted; nothing ran" };
  }
  const failed = input.assignments.filter((entry) => entry.status === "failed").length;
  if (failed > 0) return { status: "failed", detail: `${failed} of ${input.assignments.length} assignments failed` };
  return { status: "succeeded", detail: `the workforce finished ${plural(input.assignments.length, "assignment")}` };
}

/**
 * Fold what a wake's due work did (its objects, or the agents it directed) into a run that played:
 * failures fail it, by name; success says how many ran. With nothing run and nothing failed the report is unchanged,
 * unless `always` (the caller wants "0 ran" said). What was `skipped` on purpose is always said, and fails nothing.
 */
export function foldDueWork(
  played: ScheduledRunReportShape,
  { skipped = [], ...work }: DueWork & { skipped?: readonly string[] | undefined },
): ScheduledRunReportShape {
  const folded = foldRanAndFailed(played, work);
  if (skipped.length === 0) return folded;
  return { status: folded.status, detail: `${folded.detail}; ${plural(skipped.length, `scheduled ${work.noun}`)} skipped: ${skipped.join("; ")}` };
}

interface DueWork {
  ran: number;
  total: number;
  failures: readonly string[];
  noun: string;
  verb: string;
  always?: boolean;
}

function foldRanAndFailed(played: ScheduledRunReportShape, work: DueWork): ScheduledRunReportShape {
  if (work.failures.length > 0) {
    return { status: "failed", detail: `${played.detail}; ${work.failures.length} of ${work.total} scheduled ${work.noun}s failed: ${work.failures.join("; ")}` };
  }
  if (work.ran === 0 && !work.always) return played;
  // A run that already failed stays failed: what ran afterwards is said, never a reason to call it a success.
  return { status: played.status, detail: `${played.detail}; ${plural(work.ran, `scheduled ${work.noun}`)} ${work.verb}` };
}
