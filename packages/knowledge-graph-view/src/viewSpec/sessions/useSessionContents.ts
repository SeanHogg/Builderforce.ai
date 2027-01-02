/** What is in one session or two, read when somebody asks about them: before they look at, merge or delete them. */

import { useCallback, useEffect, useState } from 'react';
import type { SessionContents } from '@builderforce/creation-canvas-contract';
import type { SessionManagement } from './sessionManagement';

export interface ContentsRead {
    /** By session id; complete only when `state` is `ready`. */
    read: ReadonlyMap<string, SessionContents>;
    state: 'reading' | 'ready' | 'failed';
    /** Reads them anew: they changed since, or could not be read. */
    again(): void;
}

const NOTHING: ReadonlyMap<string, SessionContents> = new Map();

export function useSessionContents({ contents }: Pick<SessionManagement, 'contents'>, ids: readonly string[]): ContentsRead {
    const [turn, setTurn] = useState(0);
    const [got, setGot] = useState<{ key: string; read: ReadonlyMap<string, SessionContents>; failed: boolean } | null>(null);
    const key = `${turn}:${JSON.stringify(ids)}`;
    useEffect(() => {
        let current = true;
        const asked = JSON.parse(key.slice(key.indexOf(':') + 1)) as string[];
        void Promise.all(asked.map((id) => contents(id))).then((answers) => {
            if (!current) return;
            const read = new Map(answers.flatMap((answer, i) => (answer ? [[asked[i]!, answer] as const] : [])));
            setGot({ key, read, failed: read.size < asked.length });
        });
        return () => { current = false; };
    }, [contents, key]);
    const again = useCallback(() => setTurn((now) => now + 1), []);
    const answer = got?.key === key ? got : null;
    return { read: answer?.read ?? NOTHING, state: answer ? answer.failed ? 'failed' : 'ready' : 'reading', again };
}
