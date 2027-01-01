import { useTranslations } from 'next-intl';
import { useInstalledCapabilityApps } from '@/lib/marketplace/useInstalledCapabilityApps';
import { NavRow } from './NavRow';

/**
 * "Apps" in the workspace rail — the capability apps this workspace installed
 * from the marketplace (PRD 33 §4.2 step 8). Its own component so the rail does
 * not learn what an installed app is; renders nothing until one exists.
 */
export function InstalledAppsNav({ pathname, collapsed, onNavigate }: {
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const t = useTranslations('apps');
  const apps = useInstalledCapabilityApps();
  if (apps.length === 0) return null;

  return (
    <div className="nav-stage" data-stage="apps" data-testid="installed-apps-nav">
      {!collapsed && <span className="ui-eyebrow nav-stage__label">{t('navTitle')}</span>}
      <div className="nav-stage__rows">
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
    </div>
  );
}
