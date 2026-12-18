/**
 * Superadmin proof consoles client — the Wizard-of-Oz operator queue and the pilot report.
 * Mirrors `api/src/application/admin/adminProofConsoles.ts`; spread into `adminApi`.
 */

import { adminRequest } from './apiClient';

interface AdminProofRowBase {
  id: number;
  tenantId: number;
  tenantName: string | null;
  projectId: number;
  createdAt: string;
}

export interface AdminQueueRow extends AdminProofRowBase {
  ask: string;
  urgency: string | null;
  email: string | null;
  minutesWaiting: number;
  overdue: boolean;
}

export interface AdminQueueConsole {
  slaMinutes: number;
  waiting: number;
  overdue: number;
  oldestMinutes: number;
  rows: AdminQueueRow[];
}

export interface AdminPilotRow extends AdminProofRowBase {
  who: string | null;
  used: string | null;
  disappointed: string | null;
  friction: string;
  week: number | null;
}

export interface AdminPilotConsole {
  cohortSize: number;
  responses: number;
  veryDisappointedPct: number | null;
  rows: AdminPilotRow[];
}

export const adminProofConsoleApi = {
  async proofQueue(): Promise<AdminQueueConsole> {
    return adminRequest<AdminQueueConsole>('/api/admin/proof-consoles/queue');
  },
  async proofPilotReport(): Promise<AdminPilotConsole> {
    return adminRequest<AdminPilotConsole>('/api/admin/proof-consoles/pilot');
  },
};
