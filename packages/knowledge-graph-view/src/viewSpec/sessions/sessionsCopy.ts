/** The words of the World's sessions: part of the shell's one table (`AgentWorldCopy`), kept beside what says them. */
export interface SessionsCopy {
    tabSessions: string;
    emptySessions: string;
    sessionsOnGround: string;
    sessionsOffGround: string;
    /** A session's way in; {name} is the session. */
    sessionEnter: string;
    /** The session the person is in; {name} is the session. */
    sessionHere: string;
    /** {n} objects are in it. */
    sessionObjects: string;
    sessionRunning: string;
}

export const SESSIONS_COPY_EN: SessionsCopy = {
    tabSessions: 'All sessions',
    emptySessions: 'No sessions yet',
    sessionsOnGround: 'Sessions on the ground',
    sessionsOffGround: 'Not on the ground',
    sessionEnter: 'Enter {name}',
    sessionHere: 'You are in {name}',
    sessionObjects: 'Objects: {n}',
    sessionRunning: 'Agents at work',
};
