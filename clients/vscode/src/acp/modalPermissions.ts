import type { RequestPermissionRequest, RequestPermissionResponse } from "@agentclientprotocol/sdk";
import { confirmToolCall } from "../chat/confirmToolCall";
import { hostLog } from "../host/hostLog";
import { permissionResponseFor } from "./acpTurnMapping";

/** Ask the person through the shared approval modal (the native chat view has no confirm card), and answer the agent with the option that matches. */
export async function modalPermissions(params: RequestPermissionRequest): Promise<RequestPermissionResponse> {
  const label = params.toolCall.title ?? params.toolCall.toolCallId;
  const decision = await confirmToolCall({ label });
  const response = permissionResponseFor(decision, params.options);
  if (decision !== "cancelled" && response.outcome.outcome === "cancelled") {
    hostLog(`[acp runtime] the agent offered no option for "${decision}" on "${label}"; answered cancelled`);
  }
  return response;
}
