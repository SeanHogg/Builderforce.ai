import type { BuildFailure, BuildFailureInput } from '@/lib/buildDiagnostics';
import { isInstallOnlyCommand } from '@/lib/browserRuntime/installCommand';
import { isRunDeclineCode, type RunDeclineCode } from '@/lib/runTarget/runTarget';
import { LAST_OUTPUT_HEADING } from './serviceFailures';

/**
 * What kind of stop the preview's "stopped" card is about, judged from the recorded failure — each has its own headline:
 * - `install`  installing the project's packages failed (refused, or npm exited non-zero): no change of the person's broke anything;
 * - `runtime`  the run could not start at all (a {@link RunDeclineCode}: the runtime could not boot, no files…);
 * - `build`    the app's own build or dev server failed — a change broke it.
 */
type PreviewFailureKind = 'install' | 'build' | 'runtime';

type FailureFacts = Pick<BuildFailure, 'command' | 'message' | 'detail' | 'code' | 'stage'>;

export function previewFailureKind(failure: FailureFacts): PreviewFailureKind {
  if (failure.stage === 'install' || (failure.command !== undefined && isInstallOnlyCommand(failure.command))) return 'install';
  if (isRunDeclineCode(failure.code)) return 'runtime';
  return 'build';
}

/** The run decline's code, when the failure is one the UI words (`livePreview.reason.<code>`). */
export function previewFailureDecline(failure: FailureFacts): RunDeclineCode | undefined {
  return isRunDeclineCode(failure.code) ? failure.code : undefined;
}

/** A line of a tool's output that states the failure (npm's `npm error …`, a refusal), not its progress. */
const FAILURE_LINE = /\b(?:npm (?:error|ERR!)|error|refused|failed|denied|blocked)\b/i;

/**
 * The ONE line the stopped card shows: for an install, the first line of the tool's own output that states the failure
 * (`npm error Installing @angular/cli@19.2.27 was refused: …`) rather than "Exited with code 1."; otherwise the message.
 */
export function previewFailureLine(failure: FailureFacts): string {
  if (previewFailureKind(failure) !== 'install' || !failure.detail) return failure.message;
  const detail = failure.detail;
  const marker = detail.indexOf(LAST_OUTPUT_HEADING);
  const output = marker >= 0 ? detail.slice(marker + LAST_OUTPUT_HEADING.length) : detail;
  const line = output.split('\n').map((text) => text.trim()).find((text) => text && FAILURE_LINE.test(text));
  return line ?? failure.message;
}

/**
 * What the workspace run does with a manifest start that was declined: `superseded` (a newer run replaced it) is not a
 * failure and is ignored; `noBlueprint` falls back to the plain dev-server run; every other decline is recorded.
 */
export function declinedRunHandling(code: string): 'ignore' | 'fallback' | 'record' {
  if (code === 'superseded') return 'ignore';
  if (code === 'noBlueprint') return 'fallback';
  return 'record';
}

/** The declines the stopped card says "try again" for: the runtime or the blueprint read failed, which a retry can cure. */
const RETRYABLE_DECLINES: ReadonlySet<RunDeclineCode> = new Set<RunDeclineCode>(['runtimeUnavailable', 'blueprintUnavailable']);

/** Agent-facing (English), like {@link STALE_CLIENT_MESSAGE}: why a start was refused. */
const RUNTIME_IN_USE_MESSAGE = 'The app was not started: an agent is working in the browser runtime, and starting would end its work. Start the app once it has finished. The project is not at fault.';

/** True when a retry may cure the decline (the card's "try again" hint); other declines are said by their reason alone. */
export function isRetryableDecline(code: RunDeclineCode | undefined): boolean {
  return code !== undefined && RETRYABLE_DECLINES.has(code);
}

/** Agent-facing (like the other recorded failures, English): what a `staleClient` decline is, in plain words. */
export const STALE_CLIENT_MESSAGE = 'Part of Builderforce itself could not be loaded: a newer version was deployed while this tab was open, or the network is down. The page reloads by itself when a reload can help (reload it once online if it does not). The project is not at fault.';

/**
 * The words the terminal and the stopped card put after (under) a decline's worded reason: the runtime's own (the failure's message) — except for a
 * stale tab, whose reason already says it all (the chunk error stays in Problems' detail).
 */
export function declineTerminalDetail(code: string, failure: BuildFailureInput): string | undefined {
  if (code === 'staleClient' || !failure.detail) return undefined;
  return failure.message;
}

/**
 * The Problems entry for a run that could not start: the decline's code (which the card words) and its own words —
 * the first line of what threw — as the message the agent reads. Never the bare code as the message.
 */
export function declinedRunFailure(code: string, detail?: string): BuildFailureInput {
  const first = detail?.split('\n').map((text) => text.trim()).find(Boolean);
  return {
    source: 'build',
    command: 'application start',
    code,
    // A stale tab is not the project's fault: Problems (and a repair turn) read it plainly, with the chunk error as the detail.
    message: code === 'staleClient' ? STALE_CLIENT_MESSAGE : code === 'runtimeInUse' ? RUNTIME_IN_USE_MESSAGE : first ?? `The application could not start (${code}).`,
    ...(detail ? { detail } : {}),
  };
}
