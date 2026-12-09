import { useTranslations } from 'next-intl';
import type { EnvironmentSummary } from '@/lib/environments/environmentSummary';

/** What a run is called: the application's name, else its environment, else the project it belongs to. */
export function useEnvironmentTitle(): (summary: Pick<EnvironmentSummary, 'name' | 'environment' | 'projectId'>) => string {
  const t = useTranslations('environments');
  return (summary) => summary.name ?? summary.environment ?? t('project', { id: summary.projectId });
}
