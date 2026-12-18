import { describe, expect, it } from 'vitest';
import { TicketAuditService } from './ticketAuditService';
import { capturingDb, filtersTenant } from '../../test/capturedWhere';

describe('TicketAuditService.gatherSignals tenant scope', () => {
  it('regression: signoff and tool-run reads by taskId also filter on the caller tenant', async () => {
    const { db, wheres } = capturingDb([]);
    const svc = new TicketAuditService(db) as unknown as {
      gatherSignals(env: unknown, t: number, p: number, task: number, roles: string[]): Promise<unknown>;
    };
    await svc.gatherSignals({}, 9, 1, 5, []);
    expect(wheres.some((w) => filtersTenant(w, 'ticket_role_signoffs', 9))).toBe(true);
    expect(wheres.some((w) => filtersTenant(w, 'tool_runs', 9))).toBe(true);
  });
});
