import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useInstalledCapabilityApps } from '@/lib/marketplace/useInstalledCapabilityApps';
import { NavRow } from './NavRow';

/**
 * The capability apps this workspace installed from the marketplace (PRD 33 §4.2
 * step 8), listed in Reach Town after its own places. Its own component so the rail
 * does not learn what an installed app is; renders nothing until one exists.
 */
export function InstalledAppsNav({ onNavigate }: { onNavigate?: (() => void) | undefined }) {
  const t = useTranslations('apps');
  const pathname = usePathname() || '';
  const apps = useInstalledCapabilityApps();
  if (apps.length === 0) return null;

  return (
    <div role="group" aria-label={t('navTitle')} data-testid="installed-apps-nav">
      {apps.map((app) => (
        <NavRow
          key={app.id}
          href={app.homePath}
          icon={app.nameKey}
          label={t(`${app.nameKey}.name` as never)}
          active={pathname === app.homePath || pathname.startsWith(`${app.homePath}/`)}
          onNavigate={onNavigate}
        />
      ))}
    </div>
  );
}
