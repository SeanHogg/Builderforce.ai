import type {
  AgentSideConnection,
  PermissionOption,
  RequestPermissionResponse,
} from "@agentclientprotocol/sdk";
import type { GatewayClient } from "../gateway/client.js";
import type { ExecApprovalDecision } from "../infra/exec-approvals.js";
import { formatToolTitle } from "./event-mapper.js";
import { readString } from "./meta.js";

/** ACP option id → Gateway decision. Single source of truth for the mapping. */
const DECISION_BY_OPTION: Record<string, ExecApprovalDecision> = {
  "allow-once": "allow-once",
  "allow-always": "allow-always",
  deny: "deny",
};

export const EXEC_APPROVAL_OPTIONS: PermissionOption[] = [
  { optionId: "allow-once", name: "Allow once", kind: "allow_once" },
  { optionId: "allow-always", name: "Always allow", kind: "allow_always" },
  { optionId: "deny", name: "Deny", kind: "reject_once" },
];

const UNKNOWN_APPROVAL_MESSAGE = "unknown approval id";

export type ExecApprovalRequested = {
  id: string;
  command: string;
  cwd: string | null;
  sessionKey: string;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

/** Narrow the untrusted event payload; returns null when malformed or not session-scoped. */
export function parseExecApprovalRequested(payload: unknown): ExecApprovalRequested | null {
  const root = asRecord(payload);
  const request = asRecord(root?.request);
  if (!root || !request) {
    return null;
  }
  const id = readString(root, ["id"]);
  const command = readString(request, ["command"]);
  const sessionKey = readString(request, ["sessionKey"]);
  if (!id || !command || !sessionKey) {
    return null;
  }
  return { id, command, cwd: readString(request, ["cwd"]) ?? null, sessionKey };
}

/** Maps an ACP permission outcome to a Gateway decision; null = leave unresolved (another surface or the timeout decides). */
export function decisionFromPermission(res: RequestPermissionResponse): ExecApprovalDecision | null {
  if (res.outcome.outcome !== "selected") {
    return null;
  }
  return DECISION_BY_OPTION[res.outcome.optionId] ?? null;
}

type ApprovalBridgeDeps = {
  connection: Pick<AgentSideConnection, "requestPermission">;
  gateway: Pick<GatewayClient, "request">;
  /** Only sessions owned by this bridge resolve to an id. */
  resolveSessionId: (sessionKey: string) => string | undefined;
  log: (msg: string) => void;
};

export class AcpApprovalBridge {
  constructor(private readonly deps: ApprovalBridgeDeps) {}

  async handleRequested(payload: unknown): Promise<void> {
    const approval = parseExecApprovalRequested(payload);
    if (!approval) {
      return;
    }
    const sessionId = this.deps.resolveSessionId(approval.sessionKey);
    if (!sessionId) {
      return;
    }

    const res = await this.deps.connection.requestPermission({
      sessionId,
      toolCall: {
        toolCallId: `approval:${approval.id}`,
        title: formatToolTitle("exec", { command: approval.command }),
        kind: "execute",
        status: "pending",
        rawInput: { command: approval.command, cwd: approval.cwd },
      },
      options: EXEC_APPROVAL_OPTIONS,
    });
    const decision = decisionFromPermission(res);
    if (!decision) {
      return;
    }

    try {
      await this.deps.gateway.request("exec.approval.resolve", { id: approval.id, decision });
    } catch (err) {
      if (!String(err).includes(UNKNOWN_APPROVAL_MESSAGE)) {
        throw err;
      }
      // error-logging: raced by another surface; expected
      this.deps.log(`approval ${approval.id} already resolved elsewhere`);
    }
  }
}
