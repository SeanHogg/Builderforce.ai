// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useCallback, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { createHeldWriter, createRunLog, type RunLog } from '@/lib/runLog';

type Writer = (data: string) => void;

export interface WorkspaceLogs {
  /** The run/check terminal's narration, bound to the mounted terminal. */
  log: RunLog;
  /** The Output tab's narration: what a publish build prints, apart from the shell. */
  publishLog: RunLog;
  /** Raw writer into the terminal, for the lazy shell's output. */
  writeTerminal: Writer;
  /** Returns the detach the terminal runs when it is disposed. */
  onTerminalReady: (write: Writer) => () => void;
  onOutputReady: (write: Writer) => () => void;
}

/**
 * The workspace's two terminals and the narration bound to them.
 *
 * Every line the run pipeline authors goes through a `RunLog` so it is (a)
 * translated and (b) formatted by one colour/glyph vocabulary. `npm`/`vite`/`tsc`
 * output is teed through `log.raw` untouched — the tool's own words stay
 * verbatim so they remain searchable. Each terminal has ONE writer for the
 * workspace's life (`createHeldWriter`): what the auto-started run writes before
 * the xterm has loaded is held and replayed when it mounts, never dropped.
 */
export function useWorkspaceLogs(): WorkspaceLogs {
  const t = useTranslations('ide');
  const [terminal] = useState(createHeldWriter);
  const [output] = useState(createHeldWriter);

  const translate = useCallback(
    (key: string, values?: Record<string, string | number>) => t(`runLog.${key}` as never, values as never),
    [t],
  );

  const log = useMemo(() => createRunLog(terminal.write, translate), [terminal, translate]);
  const publishLog = useMemo(() => createRunLog(output.write, translate), [output, translate]);

  const onTerminalReady = useCallback((write: Writer) => terminal.attach(write), [terminal]);
  const onOutputReady = useCallback((write: Writer) => output.attach(write), [output]);
  const writeTerminal = useCallback((data: string) => terminal.write(data), [terminal]);

  return { log, publishLog, writeTerminal, onTerminalReady, onOutputReady };
}
