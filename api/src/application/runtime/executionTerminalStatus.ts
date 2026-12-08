import { ExecutionStatus } from '../../domain/shared/types';

/** Terminal = the run has settled and has no live session to steer. A "Send" to a
 *  terminal run therefore starts a NEW run instead of being a silent no-op. */
export function isTerminalExecutionStatus(status: string | null | undefined): boolean {
  return status === ExecutionStatus.COMPLETED || status === ExecutionStatus.FAILED || status === ExecutionStatus.CANCELLED;
}
