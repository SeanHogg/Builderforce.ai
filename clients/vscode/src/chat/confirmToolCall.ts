import * as vscode from "vscode";
import type { NativeApprovalRequest } from "../native/nativeRunTypes";
import { hostLog } from "../host/hostLog";
import { messageOf } from "../shared/messageOf";
import { awaitPrompt, notifyToolCallPrompt, promptAskId } from "./toolCallPromptEvents";

/** What the person answered about one paused tool call: run it, skip it, or dismissed the prompt without choosing. */
export type ToolCallDecision = "apply" | "skip" | "cancelled";

/** The part of a paused tool call the prompt reads - an in-process run's request, or an ACP runtime's permission request. */
export type ToolCallPrompt = Pick<NativeApprovalRequest, "label" | "gateReason" | "autoPauseReason" | "evidence" | "runKey">;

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
  const detail = [req.autoPauseReason, req.evidence ? vscode.l10n.t("Checks: {0}", req.evidence) : undefined].filter(Boolean).join("\n");
  const options = detail ? { modal: true, detail } : { modal: true };
  // The Agent World sees the prompt (and its answer) through one observer seam; it never changes what the person is asked.
  const askId = promptAskId(req.runKey);
  const onObserverError = (error: unknown): void => hostLog(`[confirm] a prompt observer threw: ${messageOf(error)}`);
  const decision = await awaitPrompt(askId, async () => {
    notifyToolCallPrompt({ phase: "asked", askId, label: req.label, ...(agentName ? { agentName } : {}), ...(req.runKey !== undefined ? { runKey: req.runKey } : {}) }, onObserverError);
    const pick = await vscode.window.showWarningMessage(prompt, options, apply, skip);
    return pick === apply ? "apply" : pick === skip ? "skip" : "cancelled";
  });
  notifyToolCallPrompt({ phase: "answered", askId, decision }, onObserverError);
  return decision;
}
