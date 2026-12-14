import { randomUUID } from "node:crypto";
import type { LauncherPlatformFetch, LauncherReport } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { AGENT_WORLD_REPORT_SUBJECT, APPROVAL_INBOX } from "./worldReport";

interface Pending {
  session: string;
  id: string;
  decision?: { approved: boolean; finish(accepted: boolean): void };
}
const owners = new Map<string, Pending>();

/** Resolve only after the owning launcher confirms the waiting tool was released. */
export async function releaseLauncherApproval(askId: string, approved: boolean): Promise<boolean> {
  if (!askId.startsWith("launcher:")) return false;
  const entry = owners.get(askId);
  if (!entry || entry.decision) throw new Error("This workforce approval is no longer available.");
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => finish(false), 12_000);
    function finish(accepted: boolean) {
      clearTimeout(timer);
      delete entry!.decision;
      if (accepted) resolve();
      else reject(new Error("The launcher did not confirm this workforce approval."));
    }
    entry.decision = { approved, finish };
  });
  return true;
}

export function createLauncherApprovalBridge(projectId?: string) {
  const launch = randomUUID();
  const applicationId = projectId ?? launch;
  const local = new Map<string, Pending>();
  const remove = (key: string, accepted: boolean) => {
    local.get(key)?.decision?.finish(accepted);
    local.delete(key);
    owners.delete(key);
  };
  return {
    applicationId,
    report(report: LauncherReport): LauncherReport {
      if (report.kind !== "diagnostics" || report.subject !== AGENT_WORLD_REPORT_SUBJECT) return report;
      let bodies: unknown;
      try { bodies = JSON.parse(report.text ?? ""); } catch { return report; }
      if (!Array.isArray(bodies)) return report;
      const scoped = bodies.flatMap(body => {
        if (body?.type !== "agent.waiting" && body?.type !== "agent.approved") return [body];
        if (typeof body.askId !== "string") return [];
        // The page chooses a fresh UUID for each activation (including another tab on this launch).
        const match = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}):(.{1,512})$/i.exec(body.askId);
        if (!match) return [];
        const [, session, id] = match;
        const key = `launcher:${launch}:${body.askId}`;
        const existing = local.get(key);
        if (body.type === "agent.waiting" && !existing) {
          const entry = { session: session!, id: id! };
          local.set(key, entry);
          owners.set(key, entry);
        } else if (body.type === "agent.approved") {
          if (!existing) return [];
          remove(key, body.by === "person" && body.approved === existing.decision?.approved);
        }
        return [{ ...body, askId: key }];
      });
      return { ...report, text: JSON.stringify(scoped) };
    },
    relay(next: LauncherPlatformFetch): LauncherPlatformFetch {
      return async (request, signal) => {
        const url = new URL(request.path, "http://localhost");
        const session = url.searchParams.get(APPROVAL_INBOX);
        if (!session || url.pathname !== "/api/workforce/inbox") return next(request, signal);
        if (request.method !== "GET" || url.searchParams.get("applicationId") !== applicationId)
          return { status: 403, body: null };
        const body = [...local.values()].flatMap(entry => entry.session === session && entry.decision
          ? [{ id: entry.id, approved: entry.decision.approved }] : []);
        return { status: 200, body };
      };
    },
    close() { for (const key of local.keys()) remove(key, false); },
  };
}
