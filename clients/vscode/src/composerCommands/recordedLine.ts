/**
 * The IDE command's composer line, through the SAME shared path as the chat composer: the line is recorded as the
 * person's message FIRST (`runCommandLine`, brain-embedded), then the host runs it as an acknowledged job
 * (`startComposerJob`), and the finished reply is awaited for the caller. Policy: every `/` command shows in chat history, then runs.
 *
 * Where the line is recorded: in `chatId` when the caller has one (an agent's tool call records into the chat that run belongs
 * to, so the run does not scatter a new chat per call); a NEW chat only when none is given (a person typing in the palette).
 * The wait for the reply is bounded: past the deadline the caller gets an error reply and the chat a failure line.
 */
import {
  replyRowOf,
  runCommandLine,
  startComposerJob,
  type CommandRow,
  type ComposerJobStarter,
  type ComposerOutcome,
  type ComposerReply,
  type ReplyRow,
} from "@seanhogg/builderforce-brain-embedded/composerCommands";
import { withinMs } from "@builderforce/prefetch";
import { LAUNCH_START_TIMEOUT_MS } from "./launch";

export interface RecordedLinePorts {
  host: ComposerJobStarter;
  persistence: {
    createChat(body: { title?: string }): Promise<{ id: number }>;
    sendMessages(chatId: number, rows: Array<CommandRow | ReplyRow>): Promise<unknown>;
  };
  report?: (line: string) => void;
  /** The longest the finished reply is awaited; default: the launcher's own start deadline (the longest command here). */
  timeoutMs?: number;
  /** The failure line for a reply that never came — REQUIRED, spelled once (localised by the editor wiring, `recordedLineWiring.ts`). */
  timeoutLine: (seconds: number) => string;
}

const TITLE_MAX = 60;

/** Record `line` (in `chatId`, else a new chat), run it through the host, and answer with the finished reply (or the not-a-command text). */
export async function runRecordedComposerLine(line: string, ports: RecordedLinePorts, chatId?: number): Promise<ComposerOutcome> {
  let settle: (reply: ComposerReply) => void = () => undefined;
  const finished = new Promise<ComposerReply>((resolve) => { settle = resolve; });
  let runId = "";
  let chat: number | undefined = chatId;
  const result = await runCommandLine(line, {
    record: async (rows) => {
      chat ??= (await ports.persistence.createChat({ title: line.trim().slice(0, TITLE_MAX) })).id;
      await ports.persistence.sendMessages(chat, rows);
      return chat;
    },
    ask: ({ text, chatId: askedChat, jobId }) => startComposerJob({ line: text, chatId: askedChat, jobId }, {
      host: ports.host,
      post: (frame) => settle(frame.reply),
      record: (id, row) => ports.persistence.sendMessages(id, [row]),
      ...(ports.report ? { report: ports.report } : {}),
    }),
    // No run registry is reachable here: `CommandRuns` is the PANEL's "running…" display state (brain-ui `useComposerCommands`),
    // and an IDE/agent caller has no panel to show it in. The job is tracked by its reply (bounded below), not cancelled.
    runs: { start: () => undefined, abandon: () => undefined },
    newRunId: () => (runId = crypto.randomUUID()),
  });
  switch (result.kind) {
    case "started": return { handled: true, reply: await replyOrTimeout(finished, runId, chat, ports) };
    case "notCommand": return result.text === undefined ? { handled: false } : { handled: false, text: result.text };
    case "unrecorded":
    case "refused": throw new Error(result.error);
  }
}

/** The finished reply, or — past the deadline — an error reply that is also recorded in the chat as the failure. */
async function replyOrTimeout(finished: Promise<ComposerReply>, runId: string, chat: number | undefined, ports: RecordedLinePorts): Promise<ComposerReply> {
  const timeoutMs = ports.timeoutMs ?? LAUNCH_START_TIMEOUT_MS;
  const reply = await withinMs<ComposerReply | undefined>(finished, timeoutMs, undefined);
  if (reply) return reply;
  const failure: ComposerReply = { kind: "text", tone: "error", lines: [ports.timeoutLine(Math.round(timeoutMs / 1000))] };
  if (chat !== undefined) {
    // Its own event key: a reply that finally arrives is still recorded under the job's reply key, never swallowed.
    const row: ReplyRow = { ...replyRowOf(runId, failure), eventKey: `composer:${runId}:timeout` };
    await ports.persistence.sendMessages(chat, [row]).catch((error: unknown) => {
      ports.report?.(`[composer] the timeout could not be recorded in chat ${chat}: ${error instanceof Error ? error.message : String(error)}`);
    });
  }
  return failure;
}
