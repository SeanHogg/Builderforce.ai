import { useEffect, useState } from 'react';
import type { SiteSignState } from './agentWorldTypes';
import { STAGE_SLOW_MS, STAGE_TIMEOUT_MS } from './stageTimings';

type Phase = 'waiting' | 'slow' | 'failed';

/**
 * A stage that never publishes (it threw, or its worker never answered) must not leave a blank stage.
 * Loading while a stage exists but has not published; slow after STAGE_SLOW_MS; failed after STAGE_TIMEOUT_MS.
 */
export function useStageWatchdog({ hasStage, published }: { hasStage: boolean; published: boolean }): SiteSignState {
    const [phase, setPhase] = useState<Phase>('waiting');
    const watching = hasStage && !published;
    useEffect(() => {
        setPhase('waiting');
        if (!watching) return;
        const slow = setTimeout(() => setPhase('slow'), STAGE_SLOW_MS);
        const failed = setTimeout(() => setPhase('failed'), STAGE_TIMEOUT_MS);
        return () => { clearTimeout(slow); clearTimeout(failed); };
    }, [watching]);
    if (!watching) return { status: 'ready' };
    if (phase === 'failed') return { status: 'load-failed' };
    return phase === 'slow' ? { status: 'loading', slow: true } : { status: 'loading' };
}
