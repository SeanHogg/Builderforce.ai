import { describe, expect, it, vi } from "vitest";
import type { LauncherReport } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { createLauncherApprovalBridge, releaseLauncherApproval } from "./launcherApprovalBridge";
import { AGENT_WORLD_REPORT_SUBJECT, APPROVAL_INBOX, opensAgentWorld } from "./worldReport";
import { launcherApprovalReader } from "./approvalReader";

const session = "8527d307-e833-4f73-b087-d9c61f2536ba";
const otherSession = "fc99c443-2cca-4564-bbd3-078257ba5101";
function report(type: string, page = session, fields = {}): LauncherReport {
  return { kind: "diagnostics", subject: AGENT_WORLD_REPORT_SUBJECT, text: JSON.stringify([{ type, askId: `${page}:approval-1`, ...fields }]) };
}

describe("launcher approval delivery", () => {
  it("keeps equal workforce ids isolated across two launches and two tabs; only the owner's acknowledgment releases the run", async () => {
    const a = createLauncherApprovalBridge("42");
    const b = createLauncherApprovalBridge("42");
    const ask = JSON.parse(a.report(report("agent.waiting")).text!)[0].askId;
    a.report(report("agent.waiting", otherSession));
    b.report(report("agent.waiting"));
    const pending = releaseLauncherApproval(ask, true);
    const next = vi.fn().mockResolvedValue({ status: 202, body: "cloud" });
    const signal = new AbortController().signal;
    const read = (bridge: typeof a, owner: string, project = "42") => bridge.relay(next)({
      method: "GET", path: `/api/workforce/inbox?applicationId=${project}&${APPROVAL_INBOX}=${owner}`,
    }, signal);
    expect(await read(b, session)).toEqual({ status: 200, body: [] });
    expect(await read(a, otherSession)).toEqual({ status: 200, body: [] });
    expect((await read(a, session, "43")).status).toBe(403);
    expect((await read(a, session)).body).toEqual([{ id: "approval-1", approved: true }]);
    expect(next).not.toHaveBeenCalled();
    const normal = { method: "GET", path: "/api/workforce/inbox?applicationId=42" };
    expect(await a.relay(next)(normal, signal)).toEqual({ status: 202, body: "cloud" });
    expect(next).toHaveBeenCalledWith(normal, signal);
    expect(a.report(report("agent.approved", session, { approved: true, by: "person" })).text).toContain(ask);
    await expect(pending).resolves.toBe(true);
    await expect(releaseLauncherApproval(ask, true)).rejects.toThrow();
    await expect(releaseLauncherApproval("chat-ask", false)).resolves.toBe(false);
    a.close(); b.close();
  });

  it("returns local, unlinked decisions through the browser reader, stops polling after resolution and rejects a closed launch", async () => {
    const bridge = createLauncherApprovalBridge();
    const abort = new AbortController();
    const relay = vi.fn(bridge.relay(vi.fn()));
    let id = "";
    const resolve = vi.fn(() => {
      bridge.report(report("agent.approved", id, { approved: false, by: "person" }));
      reader.done("approval-1");
      return true;
    });
    const reader = launcherApprovalReader({ signal: abort.signal, hostRelay: { platformFetch: req => relay(req, abort.signal) } } as Parameters<typeof launcherApprovalReader>[0], bridge.applicationId, resolve);
    id = reader.key("approval-1").split(":")[0]!;
    const key = JSON.parse(bridge.report(report("agent.waiting", id)).text!)[0].askId;
    const response = releaseLauncherApproval(key, false);
    reader.wait("approval-1");
    await expect(response).resolves.toBe(true);
    expect(resolve).toHaveBeenCalledWith("approval-1", false);
    expect(relay).toHaveBeenCalledTimes(1);
    bridge.report(report("agent.waiting", id));
    const closing = releaseLauncherApproval(key, false);
    bridge.close();
    await expect(closing).rejects.toThrow();
    abort.abort();
  });

  it("opens only the fixed agent world action", () => {
    const open = { kind: "diagnostics", subject: "agentWorld.open", text: "" };
    expect(opensAgentWorld(open)).toBe(true);
    expect(opensAgentWorld({ ...open, text: "some.other.command" })).toBe(false);
    expect(opensAgentWorld({ ...open, subject: "some.other.command" })).toBe(false);
    expect(opensAgentWorld({ ...open, kind: "error" })).toBe(false);
  });
});
