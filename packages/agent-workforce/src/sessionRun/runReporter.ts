/**
 * What a hosted run tells the API, and what it hears back.
 *
 * Events are sent in small batches, soon after they happen; with none, a report goes out anyway so the run is not taken for
 * one whose host has gone. Each answer carries the run's status and the messages people left for the agent.
 */
import { isFinalRefusal } from "../fetchJson.js";
import type { SessionAgentRunEvent, SessionAgentRunReport } from "./contract.js";

export const BATCH_MS = 1_000;
export const HEARTBEAT_MS = 15_000;
/** The API takes this many events in one report. */
const BATCH_MAX = 100;

/** `over`: the API holds the run as ended. `refused`: it does not take this host's reports, and the run may still be open. */
export type ReportingEnd = "over" | "refused";

export interface RunReporterDeps {
  send(events: SessionAgentRunEvent[], delivered: number[]): Promise<SessionAgentRunReport>;
  /** Give the agent a person's message. Rejects when the agent cannot take it. */
  onMessage(message: string): Promise<void>;
  /** The agent did not take this message, and it is not offered again: whoever sent it must hear so. */
  onUnread(message: string, error: unknown): void;
  /** No report will be taken any more: stop working. */
  onEnded(why: ReportingEnd): void;
  /** Something was stored: whoever shows the run may read it again. */
  onStored(): void;
  /** The run goes on, but the API did not keep these: it holds as many as it takes. They are not sent again. */
  onDropped(events: readonly SessionAgentRunEvent[]): void;
}

export interface RunReporter {
  push(event: Omit<SessionAgentRunEvent, "eventId">): void;
  /** Send what is waiting, and hear what people asked, now. False: the report failed and goes out again later. */
  flush(): Promise<boolean>;
  /** Events not stored yet that still can be. */
  pending(): number;
  stop(): void;
}

export function createRunReporter(deps: RunReporterDeps): RunReporter {
  const run = crypto.randomUUID();
  let next = 0;
  let waiting: SessionAgentRunEvent[] = [];
  const delivered = new Set<number>();
  let acknowledge: number[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sending: Promise<boolean> | null = null;
  let stopped = false;

  let dueAt = Infinity;

  /** Report within `ms`: a report already due sooner stays, so a busy agent cannot put it off. */
  const schedule = (ms: number) => {
    const due = Date.now() + ms;
    if (stopped || due >= dueAt) return;
    clearTimeout(timer);
    dueAt = due;
    timer = setTimeout(() => void flush(), ms);
  };

  const end = (why: ReportingEnd) => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    deps.onEnded(why);
  };

  async function send(): Promise<boolean> {
    clearTimeout(timer);
    dueAt = Infinity;
    const batch = waiting.slice(0, BATCH_MAX);
    const heard = acknowledge;
    try {
      const answer = await deps.send(batch, heard);
      waiting = waiting.slice(batch.length);
      acknowledge = acknowledge.filter((id) => !heard.includes(id));
      if (batch.length > 0 && answer.accepted) deps.onStored();
      // A run that is over keeps nothing more, by design: that is its end, not a loss.
      if (answer.status !== "running") { end("over"); return true; }
      if (batch.length > 0 && !answer.accepted) deps.onDropped(batch);
      for (const control of answer.controls) {
        if (delivered.has(control.id)) continue;
        delivered.add(control.id);
        acknowledge.push(control.id);
        // The report itself went through: a message the agent does not take must not make it count as failed.
        await deps.onMessage(control.message).catch((error: unknown) => deps.onUnread(control.message, error));
      }
      schedule(waiting.length > 0 || acknowledge.length > 0 ? BATCH_MS : HEARTBEAT_MS);
      return true;
    } catch (error) {
      // error-logging: the host's transport has reported the failed request. The events stay queued, under the same ids.
      if (isFinalRefusal(error)) { end("refused"); return true; }
      schedule(HEARTBEAT_MS);
      return false;
    }
  }

  async function flush(): Promise<boolean> {
    while (sending) await sending;
    if (stopped) return true;
    sending = send().finally(() => { sending = null; });
    return sending;
  }

  schedule(HEARTBEAT_MS);
  return {
    push(event) {
      waiting.push({ eventId: `${run}:${next++}`, ...event });
      schedule(BATCH_MS);
    },
    flush,
    pending: () => (stopped ? 0 : waiting.length),
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
