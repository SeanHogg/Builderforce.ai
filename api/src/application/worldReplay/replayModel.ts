/**
 * World replay — the shapes its parts share (docs/specs/agent-world-systems.md §9.5).
 *
 * A LANE reads one kind of record (runs that started, a person who left a meeting) in time order. Each is a small adapter
 * behind {@link ReplayLane}: it owns its query, its access rule and how its records read as World events. The use case
 * (`readWorldReplay.ts`) merges them and never branches on which lane a record came from.
 */
import type { ProtocolBody, WorldReplayDay, WorldReplaySourceId } from '@builderforce/agent-world/replay-page';
import type { Env } from '../../env';
import type { DbHandle } from '../shared/dbHandle';
import type { ReplayIdType, ReplayWindow } from './replayKeyset';

/** The person asking. */
export interface ReplayViewer {
  tenantId: number;
  segmentId: string;
  userId: string;
  role: string;
}

/** What is replayed: a project, or one board. */
export type ReplayTarget = { kind: 'project'; projectId: number } | { kind: 'session'; sessionId: string };

/**
 * What the viewer may read of the target, resolved once per request (`replayAccess.ts`) and never cached with the page.
 * Every field a lane's rule depends on is here, so the page's cache key is this whole object.
 */
export interface ReplayAccess {
  /** The workspace the records belong to. */
  tenantId: number;
  viewer: ReplayViewer;
  /** The project whose work is replayed; null when the board has none this viewer may read. */
  projectId: number | null;
  /** The boards this viewer is a member of. */
  sessionIds: readonly string[];
  /** The project has more boards than one replay reads. */
  sessionsPartial: boolean;
  canReadTasks: boolean;
  canReadSecurityTickets: boolean;
  isManager: boolean;
  /** Every meeting of the project, or only those the viewer organised or is listed in. */
  allMeetings: boolean;
}

/** Who did it. `name` when the record carries it; otherwise it is looked up once for the whole page. */
export type ReplayActor =
  | { kind: 'person' | 'agent' | 'host'; ref: string; name?: string }
  | { kind: 'contributor'; ref: string; name: string };

/** One record as a lane hands it over. `bodies` are written for the actor's World id. */
export interface ReplayRecord {
  /** When, to the microsecond (`2026-12-31T10:20:30.123456`, UTC). */
  at: string;
  /** Unique within the lane, and its order among records of the same instant. */
  id: string;
  actor: ReplayActor;
  bodies: (agentId: string) => ProtocolBody[];
}

export interface LaneRead {
  /** In (at, id) order, at most the window's limit. */
  records: ReplayRecord[];
  /** The lane is only complete before this instant: read on from here. */
  completeBefore?: string;
  /** Some activity could not be followed. */
  partial?: boolean;
}

export interface ReplayContext {
  env: Env;
  db: DbHandle;
  access: ReplayAccess;
}

export interface ReplayLane {
  source: WorldReplaySourceId;
  idType: ReplayIdType;
  /** The lane's access rule: whether the viewer may read anything of it. What it may read is in the query. */
  open(access: ReplayAccess): boolean;
  read(context: ReplayContext, window: ReplayWindow): Promise<LaneRead>;
  /** What was already going on when the range begins, as records at `from`. */
  opening?(context: ReplayContext, from: string): Promise<ReplayRecord[]>;
}

/** What each source keeps, and for how long. A source with no entry keeps everything. */
export interface SourceRetention {
  /** Where its full detail begins (ms). */
  detailFrom(now: number): number;
  /** Where its file paths begin (ms). */
  pathsFrom?(now: number): number;
  /** The daily summaries of the days in `[from, to)` past full detail. */
  summarize(context: ReplayContext, from: number, to: number): Promise<WorldReplayDay[]>;
}
