import { useLaunchedWorkforce } from '@/components/workforce/useLaunchedWorkforce';
import { useRuntimeElsewhere } from '@/lib/workspace/runtimeElsewhere';
import type { useLivePreview } from './useLivePreview';

/** What the preview says of its run beside the other runs of the tab: the same project, or another app, may run on another surface too. */
export function usePreviewedRun({ card, session }: Pick<ReturnType<typeof useLivePreview>, 'card' | 'session'>, projectKey: string | undefined, siteId: string | undefined) {
  // The run's own card: the board may have made another card its app since the run started.
  const askedFor = card ?? siteId;
  const inProject = useLaunchedWorkforce(projectKey, card);
  const elsewhere = useRuntimeElsewhere(projectKey ? { projectId: projectKey, ...(askedFor !== undefined && { siteId: askedFor }), session } : null);
  return {
    /** The agents shown beside the app are those of THIS run: another surface may run the project too. */
    launched: inProject && inProject.session === session ? inProject : undefined,
    /** What is said of a run that stopped (`livePreview`). */
    stoppedText: session?.stopKind === 'detach' ? 'detached' as const : elsewhere ? 'elsewhere' as const : 'stopped' as const,
  };
}
