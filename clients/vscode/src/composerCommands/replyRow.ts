/**
 * A composer command's reply as the chat row that keeps it (PRD 31 §W11): written by the HOST when the
 * job settles (`composerJobs.ts`), so a reply lands in the history even when the panel that asked has been
 * closed or reloaded. The row's shape is brain-embedded's (`composerCommandRows.ts`).
 *
 * Pure, no `vscode`. The launcher's link carries its per-launch token in the URL fragment: that is
 * stripped here, so the token is NEVER written to the journal (which syncs and outlives the launcher).
 * The live reply pushed to the webview keeps the full link, for the person to click in this session.
 */
import { composerCommandMetadata } from "@seanhogg/builderforce-brain-embedded";
import type { ComposerReply } from "./reply";

/** The reply as it may be stored: a link loses its fragment (`https://127.0.0.1:1/#token=…` → `https://127.0.0.1:1/`). */
export function persistableReply(reply: ComposerReply): ComposerReply {
  if (reply.kind !== "text" || !reply.link) return reply;
  const hash = reply.link.indexOf("#");
  return hash < 0 ? reply : { ...reply, link: reply.link.slice(0, hash) };
}

/** The reply as plain text — the row's `content`, what a copy, a search, an older build or the account's copy reads. */
export function replyText(reply: ComposerReply): string {
  if (reply.kind === "text") return [...reply.lines, ...(reply.link ? [reply.link] : [])].join("\n");
  return [...(reply.lines ?? []), ...reply.help.entries.map((entry) => `${entry.syntax} — ${entry.description}`)].join("\n");
}

/** A message row as `persistence.sendMessages` takes it. */
export interface ReplyRow {
  role: "assistant";
  content: string;
  metadata: string;
  eventKey: string;
}

/** The row that records `reply` as the answer to job `jobId` — token-free, idempotent under its event key. */
export function replyRowOf(jobId: string, reply: ComposerReply): ReplyRow {
  const stored = persistableReply(reply);
  return {
    role: "assistant",
    content: replyText(stored),
    metadata: composerCommandMetadata({ kind: "reply", jobId, reply: stored }),
    eventKey: `composer:${jobId}:reply`,
  };
}
