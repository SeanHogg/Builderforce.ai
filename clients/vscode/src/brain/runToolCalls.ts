/**
 * The host run's `runTool`: the native tool runner lent the run's Stop, and what a finished
 * call means to this host — the knowledge loop, the Changes view and the panel's feed. A
 * sub-agent's calls are its own run's, read the same way. Split out of `brainRunHost.ts`.
 */
import { isFailedToolResult, runAbortSignal } from "@seanhogg/builderforce-brain-embedded";
import { argsRecord, createNativeRunTool, toolLabel } from "../native/nativeRunTool";
import { callObjects } from "../shared/callObjects";
import type { ToolDef } from "../tools/fileTools";
import type { BrainRunHostPorts, ToolRunInfo } from "./brainRunHostContract";
import type { RunHostMessage } from "./brainRunHostProtocol";

type NativeInput = Parameters<typeof createNativeRunTool>[0];

export function createHostRunTool(input: {
  ports: Pick<BrainRunHostPorts, "onToolRun">;
  native: NativeInput;
  defs: readonly ToolDef[];
  repoReady: Promise<unknown>;
  key: number;
  chatId: number;
  broadcast: (message: RunHostMessage) => void;
}) {
  const { ports, defs, key, chatId, broadcast } = input;
  const native = createNativeRunTool(input.native);
  const recordToolRun = (def: ToolDef, record: Record<string, unknown>, out: unknown): void => {
    const ok = !isFailedToolResult(out);
    const name = def.name;
    // The knowledge record itself is kept by the loop (`knowledge`), successes only,
    // so the per-turn ledger and this run's note + code map are ONE record.
    const info: ToolRunInfo = { chatId, name, args: record, mutating: def.mutating, remote: !!def.remote, ok };
    ports.onToolRun?.(info);
    const path = def.mutating && typeof record.path === "string" && record.path ? record.path : undefined;
    broadcast({ type: "run.tool", chatId, name, mutating: def.mutating, remote: !!def.remote, ok, label: toolLabel(defs as ToolDef[], name, record), ...(path ? { path } : {}), ...callObjects(record) });
  };
  // `signal` is the call's Stop (the run's, or the step's when a steer may interrupt it).
  return async (name: string, args: unknown, signal?: AbortSignal): Promise<unknown> => {
    const def = defs.find((d) => d.name === name);
    await input.repoReady;
    // Every other call is lent the RUN's Stop, so Stop reaches every tool.
    const out = await native(name, args, signal ?? runAbortSignal(key));
    if (def) recordToolRun(def, argsRecord(args), out);
    return out;
  };
}
