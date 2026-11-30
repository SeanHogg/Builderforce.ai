import type { ToolSchema } from "@builderforce/agent-tools";
import { redactSecrets } from "@builderforce/secret-redaction";

const REASONS = ["access_denied", "missing_dependency", "environment_unavailable", "requirements_conflict"] as const;
const MAX_DETAIL = 240;

export interface RunBlockerReport {
  reason: (typeof REASONS)[number];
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
        reason: { type: "string", enum: [...REASONS] },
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
  const reason = REASONS.find((candidate) => candidate === args.reason);
  const evidence = typeof args.evidence === "string" ? args.evidence.trim() : "";
  const nextAction = typeof args.nextAction === "string" ? args.nextAction.trim() : "";
  if (!reason || !evidence || !nextAction || evidence.length > MAX_DETAIL || nextAction.length > MAX_DETAIL) return undefined;
  return { reason, evidence: redactSecrets(evidence), nextAction: redactSecrets(nextAction) };
}

export function blockerMessage(report: RunBlockerReport): string {
  return `${report.evidence}\n${report.nextAction}`;
}
