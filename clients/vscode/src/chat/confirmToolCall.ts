import * as vscode from "vscode";
import type { NativeApprovalRequest } from "../native/nativeRunTypes";

/** What the person answered about one paused tool call: run it, skip it, or dismissed the prompt without choosing. */
export type ToolCallDecision = "apply" | "skip" | "cancelled";

/** The part of a paused tool call the prompt reads - an in-process run's request, or an ACP runtime's permission request. */
export type ToolCallPrompt = Pick<NativeApprovalRequest, "label" | "gateReason" | "evidence">;

/**
 * Ask the person about one paused tool call — the turn's own, or (with `agentName`) one of its sub-agents', which may pause
 * after the turn's reply has finished. The ONE approval modal, shared by the in-process turn (`builderforceTurn.ts`) and the
 * ACP runtime client (`acp/acpRuntimeClient.ts`).
 */
export async function confirmToolCall(req: ToolCallPrompt, agentName?: string): Promise<ToolCallDecision> {
  const prompt = req.gateReason
    ? vscode.l10n.t('Governance: approve "{0}"? {1}', req.label, req.gateReason)
    : agentName
      ? vscode.l10n.t("{0} (a BuilderForce sub-agent) wants to {1}.", agentName, req.label)
      : vscode.l10n.t("BuilderForce wants to {0}.", req.label);
  const apply = vscode.l10n.t("Apply");
  const skip = vscode.l10n.t("Skip");
  // A gated publish carries the ship gate's evidence line — what was verified, what could not run (OD-3).
  const options = req.evidence ? { modal: true, detail: vscode.l10n.t("Checks: {0}", req.evidence) } : { modal: true };
  const pick = await vscode.window.showWarningMessage(prompt, options, apply, skip);
  if (pick === apply) return "apply";
  return pick === skip ? "skip" : "cancelled";
}
