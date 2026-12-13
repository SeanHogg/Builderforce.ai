/**
 * The cloud workforce talks in the session's chat without a tab (WC-G019). The page's plugin queues each chat entry
 * (`workforceChatEntry`, `@builderforce/agent-workforce` — which events are messages, their stable ids and the author's
 * `manifest:<id>` ref); THIS drains the queue on a timer and appends each flush as ONE batch on the session's timeline
 * (`POST /api/creation-sessions/:id/timeline/batch`, the batch form of the append the web canvas's `useWorkforceChat` uses),
 * authenticated as the run's tenant session (the schedule's owner, an editor of the board). The page never reaches the API:
 * it is confined to loopback (`workforceRun.mjs`), so the posts are made here, with full TLS verification.
 *
 * NO prose is written here. The platform's own framing ("took on", "asks for your approval", a grant review's state) is
 * posted as a catalog KEY with params (`metadata.i18n`, the keys the web canvas already renders) and the browser words it in
 * each viewer's language; the row's `body` carries the key as the fallback. What an agent actually SAID (a report's output,
 * the task text, a failure's reason) is the agent's own text and stays as it is.
 *
 * Idempotent: an entry's id is the row's `clientMessageId`, so a retried or replayed entry lands on the same row. A batch
 * that fails is reported (never skipped) and kept for the next flush — except a permanent 4xx refusal, which is dropped
 * and reported once (`isPermanentRefusal`).
 */
export const CHAT_FLUSH_MS = 3_000;
/** The API's `TIMELINE_BATCH_MAX`. */
export const BATCH_SIZE = 50;
const QUEUE_CAP = 500;

const NAMESPACE = 'creationCanvas.workforceChat';

/** Every catalog key this publisher can post (a test pins each to all five catalogs). */
export const CHAT_I18N_KEYS = [
  `${NAMESPACE}.assigned`, `${NAMESPACE}.approval`, `${NAMESPACE}.failed`,
  `${NAMESPACE}.grants.pending`, `${NAMESPACE}.grants.active`, `${NAMESPACE}.grants.declined`, `${NAMESPACE}.grants.failed`,
];

/** A 4xx other than "slow down / try later" never succeeds on a retry. */
export const isPermanentRefusal = (status) => status >= 400 && status < 500 && status !== 408 && status !== 429;

/** How an entry reads in Chat: the role, the agent's own text or the platform's key + params. Null: nothing to say. */
export function chatRowOf(entry) {
  switch (entry.kind) {
    case 'assignment': return { role: 'assistant', i18n: { key: `${NAMESPACE}.assigned`, params: { task: entry.task } } };
    // Empty or whitespace-only text says nothing, and the timeline refuses a message without a body.
    case 'report': return typeof entry.output === 'string' && entry.output.trim() ? { role: 'assistant', text: entry.output } : null;
    case 'approval': return { role: 'assistant', i18n: { key: `${NAMESPACE}.approval`, params: { tool: entry.tool, summary: entry.summary } } };
    case 'failure': return { role: 'assistant', i18n: { key: `${NAMESPACE}.failed`, params: { reason: entry.reason } } };
    case 'grants':
      // `accepted` is the moment between the Accept and the team being up; `active` follows it and is the one said.
      return entry.state === 'accepted' ? null : { role: 'system', i18n: { key: `${NAMESPACE}.grants.${entry.state}` } };
    default: return null;
  }
}

/** `entry` as one message of the batch body, or null when it says nothing. `authorRef` is the plugin's `manifest:<id>`. */
export function timelineMessageOf(entry) {
  const row = chatRowOf(entry);
  if (!row) return null;
  const authoredBy = entry.authorRef ? { authoredBy: { kind: 'agent', ref: entry.authorRef, name: entry.agentId } } : {};
  return {
    clientMessageId: String(entry.id).slice(0, 128),
    role: row.role,
    body: row.i18n ? row.i18n.key : row.text,
    metadata: { ...authoredBy, ...(row.i18n ? { i18n: row.i18n } : {}) },
  };
}

export function createChatPublisher({ apiBaseUrl, sessionId, tenantToken, fetchImpl = fetch, log = () => {} }) {
  const url = `${apiBaseUrl.replace(/\/$/, '')}/api/creation-sessions/${encodeURIComponent(sessionId)}/timeline/batch`;
  let pending = [];
  return {
    /** Entries waiting to be posted. */
    size: () => pending.length,
    /** Queue entries the page drained. */
    add(entries) {
      pending = [...pending, ...entries].slice(-QUEUE_CAP);
    },
    /** Post what is queued: ONE request per batch of up to {@link BATCH_SIZE}; a failed batch is logged and kept for the next flush. */
    async flush() {
      const messages = pending.map(timelineMessageOf);
      const entries = pending.filter((_, index) => messages[index]);
      const bodies = messages.filter(Boolean);
      pending = [];
      const kept = [];
      /** Post bodies[from, to). A 400 on a batch is bisected, so ONE refused message cannot take its neighbours with it. */
      const post = async (from, to) => {
        try {
          const response = await fetchImpl(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tenantToken}` },
            body: JSON.stringify({ messages: bodies.slice(from, to) }),
          });
          if (response.ok) return;
          if (response.status === 400 && to - from > 1) {
            const mid = from + Math.ceil((to - from) / 2);
            await post(from, mid);
            await post(mid, to);
            return;
          }
          // A 4xx the API will answer the same way every time (a bad message, a revoked session) is dropped and reported
          // ONCE: keeping it would re-post the same refused rows every flush and block the rows behind them. 408/429 and
          // 5xx are the API's moment, not the batch's fault — those are kept for the next flush.
          if (isPermanentRefusal(response.status)) {
            log(`[session-runner] chat message dropped: the timeline refused it with ${response.status}`);
            return;
          }
          throw new Error(`the timeline answered ${response.status}`);
        } catch (error) {
          // The status or network reason only — never the token. Kept, so the next flush retries the same row ids.
          log(`[session-runner] chat post failed: ${String(error instanceof Error ? error.message : error).slice(0, 200)}`);
          kept.push(...entries.slice(from, to));
        }
      };
      for (let from = 0; from < bodies.length; from += BATCH_SIZE) await post(from, Math.min(from + BATCH_SIZE, bodies.length));
      pending = [...kept, ...pending];
    },
  };
}

/**
 * Drain the page's queue (`globalThis.__BF_CHAT__.drain()`, the plugin) into `publisher` and post, every `everyMs`.
 * Returns `stop()`, which runs one FINAL drain-and-post, so the report an agent settled with just before the run ended
 * still reaches the chat.
 */
export function startChatFlush(page, publisher, { everyMs = CHAT_FLUSH_MS, log = () => {} } = {}) {
  let busy = null;
  const pass = async () => {
    try {
      const drained = await page.evaluate(() => globalThis.__BF_CHAT__?.drain() ?? []);
      if (Array.isArray(drained) && drained.length) publisher.add(drained);
    } catch (error) {
      log(`[session-runner] chat drain failed: ${String(error instanceof Error ? error.message : error).slice(0, 200)}`);
    }
    await publisher.flush();
  };
  const timer = setInterval(() => { busy = (busy ?? Promise.resolve()).then(pass); }, everyMs);
  return async function stop() {
    clearInterval(timer);
    await (busy ?? Promise.resolve());
    await pass();
  };
}
