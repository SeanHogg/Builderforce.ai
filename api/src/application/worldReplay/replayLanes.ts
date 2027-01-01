/**
 * World replay — every lane, as data. A new kind of record is one file in `sources/` and one line here.
 *
 * The ORDER is the order of records of the same instant (a run starts before its first call and ends after its last), and a
 * cursor names a lane by its index: add a lane where its order belongs, and cursors already handed out only end early.
 */
import type { WorldReplaySourceId } from '@builderforce/agent-world/replay-page';
import type { ReplayLane, SourceRetention } from './replayModel';
import { commits } from './sources/commits';
import { meetingsJoined, meetingsLeft } from './sources/meetings';
import { runsEnded, runsStarted } from './sources/runs';
import { sessionEdits } from './sources/sessionEdits';
import { taskMoves } from './sources/taskMoves';
import { toolCalls, toolRetention } from './sources/tools';

export const REPLAY_LANES: readonly ReplayLane[] = [runsStarted, meetingsJoined, toolCalls, taskMoves, sessionEdits, commits, meetingsLeft, runsEnded];

/** The sources that reduce what they keep. One that is not here keeps every record in full. */
export const REPLAY_RETENTION: Readonly<Partial<Record<WorldReplaySourceId, SourceRetention>>> = { tools: toolRetention };
