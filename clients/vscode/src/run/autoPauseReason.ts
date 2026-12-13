/**
 * Why a paused approval still asks while the person's Auto switch is on, as it crosses to the panel on the run's pending confirm.
 *
 * The HOST knows (a destructive command, `native/autoPausePredicate.ts`) and says it with the one localized sentence it already
 * wrote for the approval card (`NativeRunLabels.pausedEvenInAuto`); the panel shows exactly that and nothing it derives itself,
 * so a card that is only a normal approval never claims to be a destructive one. No `vscode` import: the webview imports this too.
 */

/** A paused call as the run store holds it, plus the host's reason when Auto is on and this call still asks. */
export interface PendingConfirmWithReason {
  name: string;
  args: unknown;
  evidence?: string;
  /** Set only by the host, only when Auto is on and this call is one Auto never covers. */
  autoPauseReason?: string;
}

/** The pending confirm with the host's reason on it; the same object when there is none to add. */
export function withAutoPauseReason<T extends { name: string; args: unknown }>(
  pending: T | null,
  reason: string | undefined,
): (T & { autoPauseReason?: string }) | null {
  return pending && reason ? { ...pending, autoPauseReason: reason } : pending;
}

/** The reason a pending confirm carries (the panel's note), or undefined: no card, or a card Auto would have answered. */
export function autoPauseReasonOf(pending: { name: string; args: unknown } | null | undefined): string | undefined {
  const reason = (pending as { autoPauseReason?: unknown } | null | undefined)?.autoPauseReason;
  return typeof reason === "string" && reason ? reason : undefined;
}
