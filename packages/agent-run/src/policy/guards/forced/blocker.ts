import type { ToolSchema } from "@builderforce/agent-tools";
import { redactSecrets } from "@builderforce/secret-redaction";
import { AGENT_BLOCKER_KINDS, RUN_BLOCKER_DETAIL_MAX as MAX_DETAIL, type RunBlockerKind } from "@builderforce/agent-tools/run-guards";

/** The agent's own report: `reason` names one of the agent-reportable kinds of the shared closed set. */
export interface RunBlockerReport {
  reason: RunBlockerKind;
  evidence: string;
  nextAction: string;
}

export const REPORT_BLOCKER_TOOL: ToolSchema = {
  type: "function",
  function: {
    name: "report_blocker",
    description: "End this run as incomplete when a concrete obstacle prevents the requested edit. Call this alone. Summarize the evidence without including credentials or other secrets.",
    parameters: {
      type: "object",
      properties: {
        reason: { type: "string", enum: [...AGENT_BLOCKER_KINDS] },
        evidence: { type: "string", maxLength: MAX_DETAIL },
        nextAction: { type: "string", maxLength: MAX_DETAIL },
      },
      required: ["reason", "evidence", "nextAction"],
    },
  },
};

export const BLOCKER_BRIEF = "If a concrete obstacle prevents the requested edit, call report_blocker alone with what you observed and the action needed to continue.";
export const INVALID_BLOCKER_TURN = "The requested change was not made. The required turn must call an offered change tool or submit a valid blocker report on its own.";

export function parseRunBlocker(args: Record<string, unknown>): RunBlockerReport | undefined {
  if (Object.keys(args).length !== 3) return undefined;
  const reason = AGENT_BLOCKER_KINDS.find((candidate) => candidate === args.reason);
  const evidence = typeof args.evidence === "string" ? args.evidence.trim() : "";
  const nextAction = typeof args.nextAction === "string" ? args.nextAction.trim() : "";
  if (!reason || !evidence || !nextAction || evidence.length > MAX_DETAIL || nextAction.length > MAX_DETAIL) return undefined;
  return { reason, evidence: redactSecrets(evidence), nextAction: redactSecrets(nextAction) };
}

export function blockerMessage(report: RunBlockerReport): string {
  return `${report.evidence}\n${report.nextAction}`;
}
