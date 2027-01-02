import type { ReactNode } from 'react';
import type { AgentWorldCopy } from '../agentWorldCopyTypes';
import type { ContentsRead } from './useSessionContents';

/** What is told of the contents of sessions; until then that they are on their way, or could not be read and can be asked for again. */
export function WhenRead({ contents, copy, children }: { contents: ContentsRead; copy: AgentWorldCopy; children: ReactNode }) {
    if (contents.state === 'ready') return <>{children}</>;
    if (contents.state === 'reading') return <p role="status">{copy.sessionReading}</p>;
    return <p role="alert">{copy.sessionUnread} <button type="button" className="ds-btn sm" onClick={contents.again}>{copy.sessionRetry}</button></p>;
}
