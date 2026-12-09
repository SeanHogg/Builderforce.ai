/**
 * A composer command is an ACKNOWLEDGED JOB (PRD 31 §W11): `composer.input` answers at once with
 * whether the line is a command and, when it is, the job's id; the command then runs for as long as it
 * needs (a modal trust question, a folder pick, a launcher start). When it settles the HOST records its
 * reply as a row of the chat the line was typed in (`replyRow.ts`) — so the reply lands in the history
 * even when the panel that asked has been closed or reloaded — and then pushes a `composer.reply`
 * frame so a live panel can show it (with the launcher's full link, which the stored row never has).
 * Nothing waits on the bridge's request timeout.
 *
 * Never silent: a command that throws, or a line the registry could not even be read for, is answered
 * with an error reply, recorded and pushed like any other.
 */
import type { ComposerInputResult, ComposerJobReply, ComposerReply } from "./reply";
import { replyRowOf, type ReplyRow } from "./replyRow";

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** `begin`'s answer: text for the chat, or a command whose reply is still being produced. */
export type ComposerStarted =
  | { handled: false; text?: string }
  | { handled: true; reply: Promise<ComposerReply> };

/** What a host answers when asked to begin a composer line (the registry is read here; never a model). */
export interface ComposerJobStarter {
  begin(text: string): Promise<ComposerStarted>;
}

/** What `composer.input` carries: the line, and — from the chat surface — where to record the reply and under which id. */
export interface ComposerJobRequest {
  line: string;
  /** The chat the line was recorded in; absent ⇒ the reply is pushed but not recorded (an IDE caller). */
  chatId?: number;
  /** The id the surface minted for this run: it links the input row, the reply row and the "running…" state. */
  jobId?: string;
}

export interface ComposerJobPorts {
  host: ComposerJobStarter;
  /** Push a finished job's reply to the webview that asked. */
  post: (frame: ComposerJobReply) => void;
  /** Append the reply row to the chat (the local store). Absent ⇒ replies are pushed only. */
  record?: (chatId: number, row: ReplyRow) => Promise<unknown>;
  /** A fresh job id when the request carried none (default: a random UUID). */
  newJobId?: () => string;
  /** Where a failure that is not the reply's own is reported (the output channel). */
  report?: (line: string) => void;
}

const errorReply = (message: string): ComposerReply => ({ kind: "text", tone: "error", lines: [message] });

/** A job id the surface minted is an opaque short token; anything else is replaced, never trusted into an event key. */
const SAFE_JOB_ID = /^[\w-]{1,64}$/;

/** Acknowledge a composer line now; run it, record its reply and push it later. */
export async function startComposerJob(request: ComposerJobRequest, ports: ComposerJobPorts): Promise<ComposerInputResult> {
  const { line } = request;
  const name = line.trim().split(/\s+/)[0] ?? "";
  let started: ComposerStarted;
  try {
    started = await ports.host.begin(line);
  } catch (error) {
    // The registry could not be read: the person still gets an answer, as the job's error reply.
    started = { handled: true, reply: Promise.reject(error) };
  }
  if (!started.handled) return started.text === undefined ? { handled: false } : { handled: false, text: started.text };

  const jobId = request.jobId !== undefined && SAFE_JOB_ID.test(request.jobId) ? request.jobId : (ports.newJobId ?? (() => crypto.randomUUID()))();
  void (async () => {
    const reply = await started.reply.catch((error: unknown) => {
      ports.report?.(`[composer] ${name}: ${messageOf(error)}`);
      return errorReply(messageOf(error));
    });
    let recorded = false;
    if (request.chatId !== undefined && ports.record) {
      try {
        await ports.record(request.chatId, replyRowOf(jobId, reply));
        recorded = true;
      } catch (error) {
        ports.report?.(`[composer] ${name}: the reply could not be recorded in chat ${request.chatId}: ${messageOf(error)}`);
      }
    }
    try {
      ports.post({ jobId, reply, recorded });
    } catch (error) {
      // The panel that asked is gone: the reply is in the chat (when it was recorded), which is where it is found.
      ports.report?.(`[composer] ${name}: the reply could not be pushed to its panel: ${messageOf(error)}`);
    }
  })();
  return { handled: true, jobId };
}
