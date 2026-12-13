/** Client for a Creation Session's schedule (api `application/schedule/sessionSchedule.ts`) — paid sessions run in the cloud. */
import type { GrantApproval } from '@builderforce/agent-workforce/grant-approval';
import type { RequestedGrants } from '@builderforce/agent-workforce';
import { apiRequest } from './apiClient';

export interface CreationSessionSchedule {
  enabled: boolean;
  everyMinutes: 15 | 30 | 60 | 180 | 720 | 1440;
  fromHour?: string;
  toHour?: string;
  weekdaysOnly?: boolean;
  /** A 5-field cron; when set it replaces the interval and window. */
  cron?: string;
  /** IANA zone the window and the cron are read in. */
  timezone: string;
}

export interface CreationSessionScheduleView {
  schedule: CreationSessionSchedule | null;
  nextRunAt: string | null;
  lastRun: { runId: string; status: 'succeeded' | 'failed' | 'refused'; startedAt: string; finishedAt: string; reason?: string } | null;
  /** Whether the plan includes scheduled runs (Free does not). */
  entitled: boolean;
  armed?: boolean;
  /** The grant set the owner pre-approved for unattended runs (WC-G020), when intact. */
  grantApproval: GrantApproval | null;
  /** What the session's app declares NOW (read by the API from its manifest), with the fingerprint the approval is taken of. Null: no agents declared, or unreadable. */
  declaredGrants: { grants: RequestedGrants; fingerprint: string } | null;
  /** Objects that run on their own (WC-G023), folded into this session's one alarm. */
  objectSchedules: Array<{ objectId: string; title: string; schedule: CreationSessionSchedule; nextRunAt: string | null }>;
}

/** What the owner approves: the grant set the settings showed, with the fingerprint taken of it (`grantFingerprint`). `null` revokes; omitted keeps. */
export type GrantApprovalSubmission = { grants: RequestedGrants; fingerprint: string } | null;

/** The runtime scheduler's last fire per trigger (ms since the epoch), as the cloud schedule host keeps them. */
export type ScheduleCursorMap = Record<string, number>;

const schedulePath = (id: string) => `/api/creation-sessions/${encodeURIComponent(id)}/schedule`;

export const creationSessionScheduleApi = {
  get: (id: string): Promise<CreationSessionScheduleView> => apiRequest(schedulePath(id)),
  set: (id: string, schedule: CreationSessionSchedule, grantApproval?: GrantApprovalSubmission): Promise<CreationSessionScheduleView> =>
    // 409 (`grants_changed` / `grants_unknown`) is an expected answer: the settings words it in the person's language.
    apiRequest(schedulePath(id), { method: 'PUT', body: JSON.stringify({ schedule, ...(grantApproval !== undefined ? { grantApproval } : {}) }), expectedErrors: [409] }),
  /** The scheduler cursors kept on the session (`lib/runTarget/cloudScheduleHost.ts` loads them before `runDue()`). */
  cursors: async (id: string): Promise<ScheduleCursorMap> =>
    (await apiRequest<{ cursors: ScheduleCursorMap }>(`${schedulePath(id)}/cursors`)).cursors,
  /** Replace them (the host sends every trigger it holds, so a removed trigger's cursor lapses). */
  saveCursors: async (id: string, cursors: ScheduleCursorMap): Promise<void> => {
    await apiRequest(`${schedulePath(id)}/cursors`, { method: 'PUT', body: JSON.stringify({ cursors }) });
  },
};
