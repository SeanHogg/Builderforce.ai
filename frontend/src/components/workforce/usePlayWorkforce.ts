import { useCallback, useState } from 'react';
import { useTranslations } from 'next-intl';
import { cardRunIsUp } from '@/lib/workforce/cardWorkforce';
import { playSession } from '@/lib/workspace/workspacePlay';

/**
 * PLAY for a surface that shows the app's agents (the preview's Agents view, an agent's desk in the room): the ONE button
 * behaviour. It plays the project's run as it is (`playSession` with `acceptHeld`: launched, the grant review shown inline
 * by the Agent World, kicked off once accepted) and says in the person's words why it could not — the same copy on every
 * surface, in one place, so no surface keeps its own launch path.
 *
 * `siteId`: the card the surface is about. Its agents work in its own run only, so with that run not up there is nothing to
 * launch them in, and that is said at once.
 */
export function usePlayWorkforce(projectId: string | null | undefined, siteId?: string): { play(): Promise<void>; playing: boolean; problem: string | null } {
  const t = useTranslations('agentWorkforce');
  const [playing, setPlaying] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const play = useCallback(async () => {
    if (!projectId) return;
    if (siteId !== undefined && !cardRunIsUp(projectId, siteId)) { setProblem(t('notRunning')); return; }
    setPlaying(true);
    setProblem(null);
    try {
      const result = await playSession(projectId, () => undefined, { acceptHeld: true, ...(siteId !== undefined && { siteId }) }).played;
      if (result?.status === 'no-model' || result?.status === 'no-agents') setProblem(t('noModel'));
    } catch (error) {
      setProblem(t('failed', { message: error instanceof Error ? error.message : String(error) }));
    } finally {
      setPlaying(false);
    }
  }, [projectId, siteId, t]);
  return { play, playing, problem };
}
