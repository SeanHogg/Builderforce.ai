/**
 * What a hosted run tells the API, and what it hears back.
 *
 * Events are sent in small batches, soon after they happen; with none, a report goes out anyway so the run is not taken for
 * one whose host has gone. Each answer carries the run's status and the messages people left for the agent.
 */
import type { SessionAgentRunEvent, SessionAgentRunReport } from "./contract.js";

export const BATCH_MS = 1_000;
export const HEARTBEAT_MS = 15_000;
/** The API takes this many events in one report. */
const BATCH_MAX = 100;

export interface RunReporterDeps {
  send(events: SessionAgentRunEvent[], delivered: number[]): Promise<SessionAgentRunReport>;
  /** Give the agent a person's message. It is acknowledged once this returns. */
  onMessage(message: string): Promise<void>;
  /** The run is over for the API (someone stopped it, or it is not this host's): stop working. */
  onEnded(): void;
  /** Something was stored: whoever shows the run may read it again. */
  onStored(): void;
  /** The run goes on, but the API did not keep these: it holds as many as it takes. They are not sent again. */
  onDropped(events: readonly SessionAgentRunEvent[]): void;
}

export interface RunReporter {
  push(event: Omit<SessionAgentRunEvent, "eventId">): void;
  /** Send what is waiting, and hear what people asked, now. */
  flush(): Promise<void>;
  stop(): void;
}

/** A 4xx answer will not change by asking again; anything else may. Every host's transport error carries its `status`. */
function isFinal(error: unknown): boolean {
  const status = error instanceof Error ? (error as { status?: unknown }).status : undefined;
  return typeof status === "number" && status >= 400 && status < 500 && status !== 408 && status !== 429;
}

export function createRunReporter(deps: RunReporterDeps): RunReporter {
  const run = crypto.randomUUID();
  let next = 0;
  let waiting: SessionAgentRunEvent[] = [];
  const delivered = new Set<number>();
  let acknowledge: number[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sending: Promise<void> | null = null;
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

  const end = () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    deps.onEnded();
  };

  async function send(): Promise<void> {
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
      if (answer.status !== "running") { end(); return; }
      if (batch.length > 0 && !answer.accepted) deps.onDropped(batch);
      for (const control of answer.controls) {
        if (delivered.has(control.id)) continue;
        await deps.onMessage(control.message);
        delivered.add(control.id);
        acknowledge.push(control.id);
      }
      schedule(waiting.length > 0 || acknowledge.length > 0 ? BATCH_MS : HEARTBEAT_MS);
    } catch (error) {
      // error-logging: the host's transport has reported the failed request. The events stay queued, under the same ids.
      if (isFinal(error)) end();
      else schedule(HEARTBEAT_MS);
    }
  }

  async function flush(): Promise<void> {
    while (sending) await sending;
    if (stopped) return;
    sending = send().finally(() => { sending = null; });
    await sending;
  }

  schedule(HEARTBEAT_MS);
  return {
    push(event) {
      waiting.push({ eventId: `${run}:${next++}`, ...event });
      schedule(BATCH_MS);
    },
    flush,
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
