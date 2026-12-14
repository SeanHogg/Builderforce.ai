import type { LauncherPluginContext } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { APPROVAL_INBOX } from "./worldReport";

/** The launch's authenticated relay reads decisions only while its own workforce is waiting. */
export function launcherApprovalReader(context: LauncherPluginContext, applicationId: string | undefined, resolve: (id: string, approved: boolean) => boolean) {
  const session = crypto.randomUUID();
  const pending = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reading = false;
  let failures = 0;
  const stop = () => {
    pending.clear();
    clearTimeout(timer);
  };
  context.signal.addEventListener("abort", stop, { once: true });

  async function read() {
    timer = undefined;
    const relay = context.hostRelay;
    if (reading || !pending.size || !applicationId || !relay?.platformFetch || context.signal.aborted) return;
    reading = true;
    try {
      const query = new URLSearchParams({ applicationId, [APPROVAL_INBOX]: session });
      const result = await relay.platformFetch({ method: "GET", path: `/api/workforce/inbox?${query}` });
      if (result.status !== 200 || !Array.isArray(result.body)) throw new Error("Workforce approval inbox unavailable.");
      failures = 0;
      if (!context.signal.aborted) {
        for (const answer of result.body) {
          if (typeof answer?.approved === "boolean" && pending.has(answer.id)) resolve(answer.id, answer.approved);
        }
      }
    } catch (error) {
      if (!context.signal.aborted) context.report({ kind: "error", subject: "agentWorld.approval", text: error instanceof Error ? error.message : String(error) });
      failures++;
    } finally {
      reading = false;
      if (pending.size && !context.signal.aborted && failures < 6) timer = setTimeout(read, Math.min(1000 * 2 ** failures, 8000));
    }
  }
  return {
    key(id: string) { return `${session}:${id}`; },
    wait(id: string) {
      pending.add(id);
      failures = 0;
      if (!timer && !reading) void read();
    },
    done(id: string) {
      pending.delete(id);
      if (!pending.size) { clearTimeout(timer); timer = undefined; }
    },
    stop,
  };
}
