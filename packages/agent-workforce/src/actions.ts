/**
 * External actions — publishing, a CRM lead, an outbound message — are SIMULATED in a workforce: none leaves the
 * environment. Each is written to the audit trail with who asked, what they asked, the sources it rests on and whether
 * a person approved it, and the agent is told plainly that it was simulated. Real connectors replace a handler only
 * once the platform's policy and the user's authorisation allow it; the gates (`autonomy.ts`) govern them either way.
 *
 * An action is idempotent on (agent, tool, canonical arguments): the same action asked again — a retried call, a run
 * re-dispatched after recovery — returns the first record and records nothing new. The key never contains the run id,
 * so a recovered workforce cannot repeat a side effect.
 */

export interface AuditRecord {
  id: string;
  key: string;
  agentId: string;
  runId: string;
  tool: string;
  /** The arguments as given, with long text clipped: the trail shows what was asked, not a copy of a whole draft. */
  args: Record<string, unknown>;
  sources: string[];
  simulated: true;
  at: number;
}

/** A stable JSON of a value with sorted keys, so equal arguments give equal keys. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value as Record<string, unknown>).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

const AUDIT_TEXT_LIMIT = 500;

function clipArgs(args: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(args).map(([key, value]) => [key, typeof value === "string" && value.length > AUDIT_TEXT_LIMIT ? `${value.slice(0, AUDIT_TEXT_LIMIT)}…` : value]));
}

export function createAuditTrail(options: { now?: () => number } = {}) {
  const now = options.now ?? Date.now;
  let records: AuditRecord[] = [];
  return {
    /** Record an action, or return the one already recorded for the same agent, tool and arguments. */
    record(entry: { agentId: string; runId: string; tool: string; args: Record<string, unknown>; sources: string[] }): { record: AuditRecord; duplicate: boolean } {
      const key = `${entry.agentId}\u0000${entry.tool}\u0000${canonicalJson(entry.args)}`;
      const existing = records.find((record) => record.key === key);
      if (existing) return { record: existing, duplicate: true };
      const record: AuditRecord = { id: `audit-${records.length + 1}`, key, agentId: entry.agentId, runId: entry.runId, tool: entry.tool, args: clipArgs(entry.args), sources: [...entry.sources], simulated: true, at: now() };
      records.push(record);
      return { record, duplicate: false };
    },
    all: (): readonly AuditRecord[] => records,
    snapshot: (): AuditRecord[] => records.map((record) => ({ ...record })),
    restore(saved: readonly AuditRecord[]): void {
      records = saved.map((record) => ({ ...record }));
    },
  };
}

export type AuditTrail = ReturnType<typeof createAuditTrail>;
