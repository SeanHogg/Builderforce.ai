/**
 * An IN-PAGE composer command host: the same pipeline the VS Code extension host runs (line → classify → acknowledge
 * as a job → the command runs → its reply row is recorded → the reply is pushed to listeners), without a process
 * boundary. The web composer uses it so `/starter-kit`, `/launch`… behave exactly as they do in the editor.
 *
 * The registry and the executors are read per line (a workspace opens, a page registers its commands), never captured.
 */
import {
  classifyComposerLine,
  replyToComposerLine,
  type ComposerCommandExecutor,
  type ComposerDispatchDeps,
  type ComposerDispatchText,
} from './dispatch';
import type { ComposerCommandHostPort } from './hostPort';
import { startComposerJob, type ComposerStarted } from './jobs';
import type { ComposerJobReply } from './reply';
import type { ReplyRow } from './replyRow';
import type { ComposerCommandRegistry } from './types';

export interface LocalComposerHostOptions {
  registry: () => ComposerCommandRegistry;
  executors: () => Readonly<Record<string, ComposerCommandExecutor>>;
  text: ComposerDispatchText;
  /** Append the reply row to the chat the line was typed in. */
  record: (chatId: number, row: ReplyRow) => Promise<unknown>;
  mapError?: ComposerDispatchDeps['mapError'];
  /**
   * The surface's lifetime, read per line and handed to every executor as `context.signal`. The command row has no
   * cancel control, so a running command is cancelled only when this aborts (the surface unmounts).
   */
  signal?: () => AbortSignal | undefined;
  newJobId?: () => string;
  /** Where a failure that is not the reply's own is reported (the console, a diagnostics channel). */
  report?: (line: string) => void;
}

export function createLocalComposerHost(opts: LocalComposerHostOptions): ComposerCommandHostPort {
  const listeners = new Set<(frame: ComposerJobReply) => void>();

  const begin = async (line: string): Promise<ComposerStarted> => {
    const registry = opts.registry();
    const parsed = classifyComposerLine(line, registry);
    if (!parsed.handled) return parsed;
    const reply = replyToComposerLine(parsed.input, {
      registry,
      text: opts.text,
      executors: opts.executors(),
      ...(opts.mapError ? { mapError: opts.mapError } : {}),
      ...(opts.signal ? { signal: opts.signal } : {}),
    });
    return { handled: true, reply };
  };

  const post = (frame: ComposerJobReply): void => {
    for (const listener of [...listeners]) {
      try {
        listener(frame);
      } catch (error) {
        opts.report?.(`[composer] a reply listener failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  };

  return {
    input: (req) => startComposerJob(
      {
        line: req.text,
        ...(req.chatId === undefined ? {} : { chatId: req.chatId }),
        ...(req.jobId === undefined ? {} : { jobId: req.jobId }),
      },
      {
        host: { begin },
        post,
        record: opts.record,
        ...(opts.newJobId ? { newJobId: opts.newJobId } : {}),
        ...(opts.report ? { report: opts.report } : {}),
      },
    ),
    onReply: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
