/**
 * What the workspace run says (terminal) and records (Problems) when a start fails — the decline of a manifest run,
 * a stale tab's chunk failure, or what the dev-server path threw. Kept out of `useWorkspaceRun` so the hook stays the
 * run's lifecycle, not its wording.
 */
import { RUN_LOG_RULE, type RunLog } from '@/lib/runLog';
import { recordBuildFailure } from '@/lib/buildDiagnostics';
import { startDecline } from '@/lib/runTarget/startDecline';
import type { RunProgress } from '@/lib/runTarget/runProgress';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';
import { declinedRunFailure, declineTerminalDetail } from './previewFailure';

/** Words a decline code in the person's language (`livePreview.reason.<code>`). */
type DeclineWording = (code: string) => string;

/**
 * A declined start, recorded as itself — its code (the card words it) and its own words — never as an Error whose message
 * is the bare code. The terminal: the code in the person's language, then the runtime's own words (verbatim, like all
 * tool output), unless the worded reason already says it all (a stale tab).
 */
export function reportRunDecline(projectId: WorkspaceId, log: Pick<RunLog, 'error'>, word: DeclineWording, code: string, detail?: string): void {
  const failure = declinedRunFailure(code, detail);
  recordBuildFailure(projectId, failure);
  const extra = declineTerminalDetail(code, failure);
  log.error('errorPrefix', { message: extra ? `${word(code)} ${extra}` : word(code) });
}

/**
 * What the dev-server path threw: the step it stopped at, then the failure — recorded BEFORE the terminal formatting, so the
 * agent's copy is the raw message. A chunk of an earlier deploy goes to the ONE chunk recovery and is said as a stale tab;
 * a runtime an agent works in is said as that (`startDecline`).
 * `invalidPackageJson` is the localized text the run throws itself for an unreadable package.json.
 */
export function reportRunError(
  projectId: WorkspaceId,
  log: RunLog,
  progress: RunProgress,
  word: DeclineWording,
  error: unknown,
  { command, invalidPackageJson }: { command: string; invalidPackageJson: string },
): void {
  const decline = startDecline(error);
  if (decline) {
    reportRunDecline(projectId, log, word, decline.code, decline.detail);
    return;
  }
  const errorMsg = error instanceof Error ? error.message : String(error);
  recordBuildFailure(projectId, {
    source: 'build',
    command,
    message: errorMsg.split('\n')[0] || 'The dev server failed to start.',
    detail: errorMsg,
  });
  progress.stage({ stage: 'failed' });

  // `Invalid package.json` is matched against the ENGLISH marker npm emits (EJSONPARSE) as well as our own localized
  // text, so the branch survives translation of the message we throw ourselves.
  if (errorMsg.includes('EJSONPARSE') || errorMsg === invalidPackageJson) {
    log.errorBlock('packageJsonErrorTitle', ['packageJsonErrorBody', 'packageJsonErrorHint']);
    // The example is code, not prose — it is what must be typed, so it is shown verbatim rather than translated.
    log.step('expectedFormat');
    log.raw('{\r\n  "name": "my-app",\r\n  "version": "1.0.0",\r\n  "scripts": { "dev": "vite" },\r\n  "dependencies": { ... }\r\n}\r\n');
    return;
  }
  const outputMatch = errorMsg.includes('output:') ? errorMsg.match(/output:\n([\s\S]+)/) : null;
  if (outputMatch) {
    log.errorBlock('devServerErrorTitle', []);
    log.raw(outputMatch[1]);
    log.raw(`\r\n\x1b[31m${RUN_LOG_RULE}\x1b[0m\r\n`);
    return;
  }
  log.error('errorPrefix', { message: errorMsg });
}
