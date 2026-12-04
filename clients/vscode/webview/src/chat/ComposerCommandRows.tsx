/**
 * How a composer command's rows are drawn in the transcript (PRD 31 §W11). They are ordinary chat
 * messages (`composerCommandRows.ts` in brain-embedded): the person's typed line is a user message,
 * the host's reply an assistant-side message that carries its structured reply in its metadata. The
 * timeline's `renderMessage` hook asks this for every row and it answers only for those two kinds —
 * `undefined` leaves every other message to the timeline's own renderer.
 *
 * The line shows its run's state: "running…" while this panel waits on the host, nothing once a reply row
 * follows it, and "interrupted" when neither holds (the panel reloaded or the host restarted mid-command,
 * so no reply is coming). The reply is drawn by the ONE reply component (`ComposerCommandReply`) — from the
 * LIVE reply this session was pushed when there is one (its launcher link keeps the token), else from the row.
 */
import { useCallback, useRef, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { parseComposerCommandRow, type BrainMessage } from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsCommands } from '@seanhogg/builderforce-brain-ui';
import type { ComposerReply } from '../../../src/composerCommands/reply';
import type { InitData } from '../bridge/vscodeBridge';
import { ComposerCommandReply } from './ComposerCommandReply';
import { makeT } from './chatLabels';
import { commandRunStatus, type CommandRuns } from './composerRunStore';

/** The job ids that have a reply row in these messages: what a reload sees as answered. */
export function answeredJobIds(messages: readonly BrainMessage[]): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const message of messages) {
    const row = parseComposerCommandRow(message);
    if (row?.kind === 'reply' && row.jobId) ids.add(row.jobId);
  }
  return ids;
}

interface RowContext {
  init: InitData;
  runs: CommandRuns;
  persistedAnswered: ReadonlySet<string>;
}

function CommandInput({ text, runId, ctx }: { text: string; runId: string | undefined; ctx: RowContext }) {
  const state = useSyncExternalStore(ctx.runs.subscribe, ctx.runs.snapshot);
  const t = makeT(ctx.init.labels);
  const status = runId === undefined ? 'done' : commandRunStatus(runId, state, ctx.persistedAnswered);
  return (
    <>
      <span className="bf-command-input">{text}</span>
      {status === 'running' && <span className="bf-command-running" role="status">{t('app.commandRunning', 'Running…')}</span>}
      {status === 'interrupted' && <span className="bf-command-running" role="status">{t('app.commandInterrupted', 'Interrupted — no reply was recorded.')}</span>}
    </>
  );
}

function CommandReply({ stored, runId, ctx, commands, onRun }: {
  stored: ComposerReply;
  runId: string | undefined;
  ctx: RowContext;
  commands: PromptOptionsCommands | undefined;
  onRun: (line: string) => void;
}) {
  const state = useSyncExternalStore(ctx.runs.subscribe, ctx.runs.snapshot);
  const live = runId === undefined ? undefined : state.live.get(runId);
  return <ComposerCommandReply reply={live ?? stored} init={ctx.init} commands={commands} onRun={onRun} />;
}

/**
 * The timeline's `renderMessage` for command rows. Stable for the surface's life (the timeline rows are
 * memoized on it): the live menu handlers, `init` and the loaded messages are read through a ref at render time.
 */
export function useCommandRowRenderer(live: {
  init: InitData;
  runs: CommandRuns;
  messages: readonly BrainMessage[];
  commands: PromptOptionsCommands | undefined;
  onRun: (line: string) => void;
}): (msg: BrainMessage) => ReactNode | undefined {
  const latest = useRef(live);
  latest.current = live;
  // Recomputed only when the messages change; read by the rows at their render, in the same commit.
  const answered = useRef<{ from: readonly BrainMessage[]; ids: ReadonlySet<string> }>({ from: [], ids: new Set() });
  if (answered.current.from !== live.messages) answered.current = { from: live.messages, ids: answeredJobIds(live.messages) };
  return useCallback((msg: BrainMessage) => {
    const row = parseComposerCommandRow(msg);
    if (!row) return undefined;
    const { init, runs, commands, onRun } = latest.current;
    const ctx: RowContext = { init, runs, persistedAnswered: answered.current.ids };
    if (row.kind === 'input') return <CommandInput text={msg.content} runId={row.jobId} ctx={ctx} />;
    return <CommandReply stored={row.reply as ComposerReply} runId={row.jobId} ctx={ctx} commands={commands} onRun={onRun} />;
  }, []);
}
