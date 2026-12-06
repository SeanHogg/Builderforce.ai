/**
 * An approval's status as of NOW (docs/specs/zero-cost-platform.md §3.1: `approval-expiry`, status
 * computed on read).
 *
 * A `pending` request whose `expiresAt` has passed IS expired, whether or not anything has written
 * that down yet. Nothing runs on a clock, so the read derives it and the `approval-expiry` operation
 * only persists what readers already see (and tells the team). One rule, here, for every reader.
 */

interface Expirable {
  status: string;
  expiresAt?: Date | string | null;
}

/** The status a reader should act on: `expired` for a pending request past its deadline, else the stored status. */
export function effectiveApprovalStatus(row: Expirable, now: Date = new Date()): string {
  if (row.status !== 'pending' || row.expiresAt == null) return row.status;
  return new Date(row.expiresAt).getTime() <= now.getTime() ? 'expired' : row.status;
}

/** `row` with its status replaced by {@link effectiveApprovalStatus} (the same object when nothing changes). */
export function withEffectiveStatus<T extends Expirable>(row: T, now: Date = new Date()): T {
  const status = effectiveApprovalStatus(row, now);
  return status === row.status ? row : { ...row, status };
}
