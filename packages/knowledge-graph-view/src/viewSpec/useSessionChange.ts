/**
 * One World goes from session to session (`AgentWorldSurfaceProps.sessions`). What a person picked, opened or asked for in the one they
 * leave is that session's own, so it is let go here. `entered`: the session, null over the whole World, undefined while none is known.
 */
import { useEffect, useRef } from 'react';

export function useSessionChange(entered: string | null | undefined, onChange: (entered: string | null) => void): void {
    const was = useRef(entered);
    const now = useRef(onChange);
    now.current = onChange;
    useEffect(() => {
        if (entered === undefined || was.current === entered) return;
        const first = was.current === undefined;
        was.current = entered;
        // The list that only now arrived says where the person already was: they left nothing.
        if (!first) now.current(entered);
    }, [entered]);
}
