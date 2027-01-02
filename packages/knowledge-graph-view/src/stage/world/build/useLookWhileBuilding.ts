/** Build is done from above: it puts the World in Look, and is left with Look or with the open ground. */

import { useContext, useEffect, useRef } from 'react';
import type { BuildTool } from '../../../viewSpec/build/worldBuild';
import { WorldModeContext } from '../../../viewSpec/worldMode';

/** True while there is Build to do here. */
export function useLookWhileBuilding(tool: BuildTool | null | undefined): boolean {
    const { mode, setMode } = useContext(WorldModeContext), on = Boolean(tool), looking = mode === 'look';
    const now = useRef(tool);
    now.current = tool;
    const looked = useRef(false);
    useEffect(() => {
        if (!on) { looked.current = false; return; }
        if (looking) looked.current = true;
        else if (looked.current) now.current?.leave();
        else setMode('look');
    }, [on, looking, setMode]);
    // The ground went (a person walked into a building). Asked a moment later, as React may mount the same layer again at once.
    const here = useRef(false);
    useEffect(() => {
        here.current = true;
        return () => { here.current = false; queueMicrotask(() => { if (!here.current) now.current?.leave(); }); };
    }, []);
    return on && looking;
}
