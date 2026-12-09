import { useTranslations } from 'next-intl';
import { ProblemsPanel } from '@/components/builder/ProblemsPanel';
import { useBuildFailures } from '@/components/builder/useBuildFailures';
import { workspaceIdOf } from '@/lib/environments/environmentCaptureSections';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';
import styles from './environments.module.css';

function BuildFailures({ workspace }: { workspace: WorkspaceId }) {
  const failures = useBuildFailures(workspace);
  return <div className={styles.builds}><ProblemsPanel projectId={workspace} failures={failures} /></div>;
}

/**
 * The builds and checks of this environment's workspace: the Problems list the Builder already keeps (the build's
 * and the checks' failures, and what the preview raised), mounted as is — one ledger, one list.
 */
export function BuildsTab({ projectId }: { projectId: string }) {
  const t = useTranslations('environments');
  const workspace = workspaceIdOf(projectId);
  if (workspace === null) return <p className={styles.muted}>{t('builds.unavailable')}</p>;
  return <BuildFailures workspace={workspace} />;
}
