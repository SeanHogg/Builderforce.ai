/**
 * Write one line to the host's log from a module that must not load `vscode` with it.
 *
 * The editor's output channel lives in `errorReporter`, which imports `vscode`. This module
 * never imports it, not even lazily: the extension binds the channel here at activation
 * (`bindHostLogSink(logLine)` in `extension.ts`), and a host that never binds one (the
 * pipeline bench, any headless run under vitest) gets the line on `console.warn`. A lazy
 * import used to stand here; outside the extension host it failed on every line, so each
 * logged model failure came with a second `Cannot find package 'vscode'` error (DEFER-G032).
 */

export type HostLogSink = (line: string) => void;

let sink: HostLogSink | undefined;

/** Route every `hostLog` line to `next` (the editor's output channel). Returns the unbind. */
export function bindHostLogSink(next: HostLogSink): () => void {
  sink = next;
  return () => {
    if (sink === next) sink = undefined;
  };
}

export function hostLog(line: string): void {
  if (!sink) {
    console.warn(line);
    return;
  }
  try {
    sink(line);
  } catch (error) {
    console.warn(line, error);
  }
}
