/**
 * ONE composer command, from the panel's side (PRD 31 §W11): the line the person typed (or an Actions
 * entry / a reply's follow-up ran) is recorded as THEIR message first — before the host is asked
 * anything — then the host is asked (`composer.input` acknowledges at once). From there the HOST owns
 * the command: it runs it, records its reply as the next row of the chat and pushes a frame, so the
 * reply is in the history even if this panel is closed or reloaded meanwhile (`composerJobs.ts`).
 * Both rows persist with the chat (`composerCommandRows.ts` in brain-embedded) and neither is model input.
 *
 * Pure orchestration over ports, so the order (line recorded → host asked) and every failure are
 * testable without a webview. The ports are wired in `useComposerCommands.ts`.
 */
import { composerCommandMetadata } from '@seanhogg/builderforce-brain-embedded';
import type { ComposerInputResult } from '../../../src/composerCommands/reply';
import type { CommandRuns } from './composerRunStore';

/** A message row as `persistence.sendMessages` takes it. */
export interface CommandRow {
  role: 'user';
  content: string;
  metadata: string;
  eventKey: string;
}

export interface CommandRunPorts {
  /** Append rows to the command's chat (creating the chat first when this is a draft); answers that chat's id. */
  record: (rows: CommandRow[]) => Promise<number>;
  /** `composer.input`: the host's immediate answer. Rejects when the host refused the request (no host, bridge error). */
  ask: (request: { text: string; chatId: number; jobId: string }) => Promise<ComposerInputResult>;
  runs: Pick<CommandRuns, 'start' | 'abandon'>;
  /** A fresh id for this run: it links the input row, the reply row and the "running…" state. */
  newRunId: () => string;
}

export type CommandRunResult =
  /** The line is recorded and the host took it: its reply row and frame follow, whenever the command settles. */
  | { kind: 'started' }
  /** The line could not be recorded in the chat, so the host was not asked. */
  | { kind: 'unrecorded'; error: string }
  /** The host never took the line (no host, bridge error): nothing will answer it. */
  | { kind: 'refused'; error: string }
  /**
   * The host says it is not a command. The panel decides with the SAME grammar (`composerCommandName`), so this is
   * only a host that disagrees; the row stays and the caller gives the line back rather than sending a second turn.
   */
  | { kind: 'notCommand'; text?: string };

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * Lines whose request the host refused, by the line: the input row is already in the chat (a message row cannot be
 * withdrawn through the persistence port), so a RETRY of the same line re-asks the host under that row's id instead
 * of recording a second row. One per panel.
 */
export type RefusedRuns = Map<string, { runId: string; chatId: number }>;

export async function runCommandLine(line: string, ports: CommandRunPorts, refused: RefusedRuns = new Map()): Promise<CommandRunResult> {
  const again = refused.get(line);
  const runId = again?.runId ?? ports.newRunId();
  ports.runs.start(runId);
  let chatId: number;
  if (again) {
    chatId = again.chatId; // the row from the refused attempt is reused: one line, one row
  } else {
    try {
      chatId = await ports.record([{
        role: 'user',
        content: line,
        metadata: composerCommandMetadata({ kind: 'input', jobId: runId }),
        eventKey: `composer:${runId}:input`,
      }]);
    } catch (error) {
      ports.runs.abandon(runId);
      return { kind: 'unrecorded', error: messageOf(error) };
    }
  }
  try {
    const ack = await ports.ask({ text: line, chatId, jobId: runId });
    refused.delete(line);
    if (ack.handled) return { kind: 'started' };
    ports.runs.abandon(runId);
    return { kind: 'notCommand', ...(ack.text === undefined ? {} : { text: ack.text }) };
  } catch (error) {
    ports.runs.abandon(runId);
    refused.set(line, { runId, chatId });
    return { kind: 'refused', error: messageOf(error) };
  }
}
