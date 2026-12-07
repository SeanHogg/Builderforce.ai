/**
 * The autonomy mode, as the kernel's governance gates (`RunPolicy.approvalGates`). The gate is the ONE place a tool
 * call is allowed, asked about or refused, so the mode is enforced by the kernel on every run — not by a brief the
 * model could ignore.
 *
 * - `advisory`: every external tool is blocked (and, being unscoped, never even advertised). Agents research, decide
 *   and draft; nothing leaves.
 * - `supervised` (default): every external tool waits for a person's approval.
 * - `autonomous`: the allowlist alone decides.
 *
 * Whatever the mode, a tool in `capabilities.workforce.approvals` waits for a person. Discovering a prospect or a
 * public discussion never authorises contacting it: contact is an external tool, gated like every other.
 */
import type { RunPolicy } from "@builderforce/agent-run";
import type { WorkforceAgent, WorkforceOrg } from "./org.js";
import { EXTERNAL_TOOL_KEYS, toolName } from "./tools.js";

export type PolicyGate = RunPolicy["approvalGates"][number];

export function autonomyGates(org: Pick<WorkforceOrg, "autonomy" | "approvals">, agent: Pick<WorkforceAgent, "tools">): PolicyGate[] {
  const gates: PolicyGate[] = [];
  const external = EXTERNAL_TOOL_KEYS.filter((key) => agent.tools.includes(key));
  if (org.autonomy === "advisory") {
    for (const key of external) {
      gates.push({ id: `workforce.advisory:${key}`, tool: toolName(key), effect: "block", reason: "The workforce is advisory: it researches and drafts, and takes no external action." });
    }
  } else if (org.autonomy === "supervised") {
    for (const key of external) {
      gates.push({ id: `workforce.supervised:${key}`, tool: toolName(key), effect: "require-approval", reason: "The workforce is supervised: a person approves each external action." });
    }
  }
  for (const key of org.approvals) {
    // A tool the mode already blocks or asks about keeps that gate.
    if (!agent.tools.includes(key) || gates.some((gate) => gate.tool === toolName(key))) continue;
    gates.push({ id: `workforce.approval:${key}`, tool: toolName(key), effect: "require-approval", reason: `"${key}" always needs a person's approval in this workforce.` });
  }
  return gates;
}
