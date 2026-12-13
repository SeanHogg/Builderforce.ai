/**
 * Meetings + calendar client — live video/audio (WebRTC mesh), scheduling, availability
 * and per-user calendar connections. Split out of `builderforceApi.ts`; same transport
 * (`apiClient.apiRequest`), so auth, emulation and locale headers are unchanged.
 */

import { apiRequest } from './apiClient';
import { summarizeMeetingClientFirst } from './brain/webClientFirst';

const request = apiRequest;

// ---------------------------------------------------------------------------
// Meetings — live video/audio (WebRTC mesh) + scheduling. /api/meetings/*
// ---------------------------------------------------------------------------
export type MeetingKind = 'standup' | 'planning' | 'retrospective' | 'adhoc' | 'direct' | 'interview' | 'review';
export type MeetingStatus = 'scheduled' | 'live' | 'ended' | 'cancelled';

export interface Meeting {
  id: string;
  projectId: number | null;
  kind: MeetingKind;
  title: string;
  description: string | null;
  scheduledAt: string | null;
  durationMinutes: number;
  status: MeetingStatus;
  createdBy: string | null;
  roomKey: string;
  /** Team Chat backchannel (0294): the meeting's persistent group chat — joining
   *  opens it, and absentees still post their update there. Null when unlinked. */
  chatId: number | null;
  videoEnabled: boolean;
  calendarProvider: string | null;
  calendarEventId: string | null;
  calendarHtmlLink: string | null;
  startedAt: string | null;
  endedAt: string | null;
  /** Recording/transcription (0330): generated minutes (recap + decisions + action
   *  items), also posted into the linked team chat. Null until summarized. */
  summary: string | null;
  summaryGeneratedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface MeetingAttendee {
  id: string;
  meetingId: string;
  memberKind: string;
  memberRef: string;
  memberName: string;
  email: string | null;
  role: string;
  response: 'invited' | 'accepted' | 'declined' | 'tentative';
  joinedAt: string | null;
  leftAt: string | null;
}
export interface MeetingDetail { meeting: Meeting; attendees: MeetingAttendee[]; }
export interface MeetingTranscriptSegment {
  id: string;
  speakerRef: string;
  speakerName: string;
  speakerKind: 'human' | 'agent';
  text: string;
  atMs: number;
  createdAt: string;
}
export interface MeetingTranscript {
  segments: MeetingTranscriptSegment[];
  summary: string | null;
  summaryGeneratedAt: string | null;
}
export interface MeetingJoinInfo {
  roomKey: string;
  videoEnabled: boolean;
  iceServers: unknown[];
  meeting: MeetingDetail;
}
export interface MeetingCreate {
  title?: string;
  kind?: MeetingKind;
  projectId?: number | null;
  scheduledAt?: string | null;
  durationMinutes?: number;
  videoEnabled?: boolean;
  attendees?: Array<{ kind?: string; ref: string; name: string; email?: string; role?: string }>;
  organizerName?: string;
  organizerEmail?: string;
  /** Team Chat (0294): scope the meeting's backing team chat to a named workforce
   *  team, and opt in/out of linking one (defaults on for team ceremonies). */
  teamId?: number | null;
  linkTeamChat?: boolean;
}

/** A weekly recurring availability window. day 0=Sun..6=Sat; start/end minutes from midnight. */
export interface AvailabilityWindow { day: number; start: number; end: number; }
export interface AvailabilityProfile { timezone: string; windows: AvailabilityWindow[]; }
export interface TimeSlot { startISO: string; endISO: string; }
export interface FreeBusy {
  availability: Array<AvailabilityProfile & { userId: string }>;
  busy: Array<{ userId: string; intervals: TimeSlot[] }>;
}

const MEETINGS_BASE = '/api/meetings';
export const meetingsApi = {
  list: (opts?: { projectId?: number; scope?: 'upcoming' | 'all' }): Promise<{ meetings: MeetingDetail[] }> => {
    const qs = new URLSearchParams();
    if (opts?.projectId) qs.set('projectId', String(opts.projectId));
    if (opts?.scope) qs.set('scope', opts.scope);
    const s = qs.toString();
    return request(`${MEETINGS_BASE}${s ? `?${s}` : ''}`);
  },
  get: (id: string): Promise<MeetingDetail> => request(`${MEETINGS_BASE}/${id}`),
  create: (body: MeetingCreate): Promise<MeetingDetail> =>
    request(MEETINGS_BASE, { method: 'POST', body: JSON.stringify(body) }),
  patch: (id: string, body: Partial<Pick<MeetingCreate, 'title' | 'scheduledAt' | 'durationMinutes' | 'videoEnabled'>>): Promise<MeetingDetail> =>
    request(`${MEETINGS_BASE}/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  join: (id: string, body?: { name?: string; email?: string }): Promise<MeetingJoinInfo> =>
    request(`${MEETINGS_BASE}/${id}/join`, { method: 'POST', body: JSON.stringify(body ?? {}) }),
  leave: (id: string): Promise<void> => request(`${MEETINGS_BASE}/${id}/leave`, { method: 'POST' }),
  rsvp: (id: string, response: 'accepted' | 'declined' | 'tentative'): Promise<MeetingDetail> =>
    request(`${MEETINGS_BASE}/${id}/rsvp`, { method: 'POST', body: JSON.stringify({ response }) }),
  start: (id: string): Promise<MeetingDetail> => request(`${MEETINGS_BASE}/${id}/start`, { method: 'POST' }),
  end: (id: string): Promise<MeetingDetail> => request(`${MEETINGS_BASE}/${id}/end`, { method: 'POST' }),
  cancel: (id: string): Promise<MeetingDetail> => request(`${MEETINGS_BASE}/${id}/cancel`, { method: 'POST' }),
  /** TURN/STUN config for ONE room: the server only mints it for a room the caller may join. */
  ice: (mode: 'direct-only' | 'relay-fallback', room: string): Promise<{ iceServers: unknown[]; mode: 'direct-only' | 'relay-fallback'; turnEnabled: boolean }> =>
    request(`${MEETINGS_BASE}/ice?mode=${mode}&room=${encodeURIComponent(room)}`),

  // Recording / transcription + agent voice (0330).
  transcript: (id: string, sinceAtMs?: number): Promise<MeetingTranscript> => request(`${MEETINGS_BASE}/${id}/transcript${sinceAtMs != null ? `?sinceAtMs=${Math.max(0, Math.floor(sinceAtMs))}` : ''}`),
  /** Append one final caption line (from the caller's own browser speech-to-text). */
  appendTranscript: (id: string, text: string): Promise<{ ok: boolean; id: string | null }> =>
    request(`${MEETINGS_BASE}/${id}/transcript`, { method: 'POST', body: JSON.stringify({ text }) }),
  /** Have an agent attendee speak (LLM turn → caption + browser voice). */
  agentTurn: (id: string, agentRef: string, prompt?: string): Promise<{ text: string; atMs: number; agentRef: string; agentName: string }> =>
    request(`${MEETINGS_BASE}/${id}/agent-turn`, { method: 'POST', body: JSON.stringify({ agentRef, prompt }) }),
  /** Generate + store meeting minutes from the transcript (posts into the team chat). */
  summarize: (id: string): Promise<{ summary: string; meeting: MeetingDetail }> => summarizeMeetingClientFirst(`${MEETINGS_BASE}/${id}`, request),

  // Availability (bookable working hours) + "find a time".
  myAvailability: (): Promise<AvailabilityProfile> => request(`${MEETINGS_BASE}/availability/me`),
  setMyAvailability: (body: AvailabilityProfile): Promise<AvailabilityProfile> =>
    request(`${MEETINGS_BASE}/availability/me`, { method: 'PUT', body: JSON.stringify(body) }),
  availability: (refs: string[]): Promise<{ availability: Array<AvailabilityProfile & { userId: string }> }> =>
    request(`${MEETINGS_BASE}/availability?refs=${encodeURIComponent(refs.join(','))}`),
  freeBusy: (refs: string[], fromISO: string, toISO: string): Promise<FreeBusy> =>
    request(`${MEETINGS_BASE}/freebusy?refs=${encodeURIComponent(refs.join(','))}&from=${encodeURIComponent(fromISO)}&to=${encodeURIComponent(toISO)}`),
  suggest: (refs: string[], durationMinutes: number, fromISO: string, toISO: string, count = 6): Promise<{ slots: TimeSlot[] }> =>
    request(`${MEETINGS_BASE}/suggest?refs=${encodeURIComponent(refs.join(','))}&durationMinutes=${durationMinutes}&from=${encodeURIComponent(fromISO)}&to=${encodeURIComponent(toISO)}&count=${count}`),
};

// ---------------------------------------------------------------------------
// Calendar connections (per-user Google / Microsoft OAuth). /api/calendar/*
// ---------------------------------------------------------------------------
export interface CalendarConnectionInfo { id: string; provider: string; accountEmail: string | null; calendarId: string; }
export interface CalendarEventItem {
  id: string; title: string; startISO: string; endISO: string;
  htmlLink?: string; location?: string; organizer?: string; provider: string;
}

const CALENDAR_BASE = '/api/calendar';
export const calendarApi = {
  providers: (): Promise<{ providers: string[]; connections: CalendarConnectionInfo[] }> =>
    request(`${CALENDAR_BASE}/providers`),
  connectUrl: (provider: string, returnTo = '/meetings'): Promise<{ authUrl: string }> =>
    request(`${CALENDAR_BASE}/connect/${provider}?returnTo=${encodeURIComponent(returnTo)}`),
  disconnect: (id: string): Promise<void> =>
    request(`${CALENDAR_BASE}/connections/${id}`, { method: 'DELETE' }),
  events: (days = 14): Promise<{ events: CalendarEventItem[] }> =>
    request(`${CALENDAR_BASE}/events?days=${days}`),
};
