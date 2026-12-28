export type TaskSyncState = 'queued' | 'synced' | 'local';
export type LedgerOutcome = 'done' | 'failed' | 'declined';
export interface LedgerFacts {
  tool: string;
  target: string;
  tabId: number | null;
  url: string;
  outcome: LedgerOutcome;
  detail: string;
  image?: string;
}

/** The slice of a ledger entry that rides on the tool result (and so the step row). */
export interface LedgerStamp {
  tool: string;
  target: string;
  tabId: number | null;
  url: string;
  outcome: LedgerOutcome;
  at: string;
}
