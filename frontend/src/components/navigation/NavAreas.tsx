import { useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ActivePlace } from '@/components/shell/ActivePlace';
import { useAuth } from '@/lib/AuthContext';
import { hrefReachable, useNavPlaces } from '@/lib/destinations/useNavPlaces';
import { STAGES, type Stage } from '@/lib/navGroups';
import { firstReachable, isActiveRow, railRows } from '@/lib/navPlaces';
import { readLocalJson, storageSubscription, writeLocalJson } from '@/lib/storage';
import { isStageRoute } from '@/lib/workbenchPolicy';
import { NavRow } from './NavRow';

/** Persisted per area, separately from the rail's own collapsed state — a
 *  collapsed AREA inside an expanded rail is a different intention from a
 *  collapsed rail, so neither may infer the other. */
const COLLAPSE_KEY = 'bf-nav-stage-collapsed';
const COLLAPSE_EVENT = 'bf-nav-stage-collapsed-change';

const subscribe = storageSubscription(COLLAPSE_KEY, COLLAPSE_EVENT);
/** Every area open: what the server renders, and the first client paint with it. */
const NOTHING_FOLDED = '{}';
/** The choice where storage refused it: it still holds for this visit. */
let unsaved: Record<string, boolean> | null = null;
const readFolded = () => JSON.stringify(unsaved ?? readLocalJson<Record<string, boolean>>(COLLAPSE_KEY) ?? {});

function useAreaCollapse(): { folded: Record<string, boolean>; toggle: (stage: Stage) => void } {
  const stored = useSyncExternalStore(subscribe, readFolded, () => NOTHING_FOLDED);
  const folded = JSON.parse(stored) as Record<string, boolean>;
  const toggle = (stage: Stage) => {
    const next = { ...folded, [stage]: !folded[stage] };
    unsaved = writeLocalJson(COLLAPSE_KEY, next) ? null : next;
    window.dispatchEvent(new Event(COLLAPSE_EVENT));
  };
  return { folded, toggle };
}

/**
 * The five areas (Idea, Make, Run, Measure, Reach) and Account, each listing its
 * few places. Sections and views are not rows here: the open place's header draws
 * them (`ShellIndex`), from the same `navPlaces` data.
 *
 * Every area header folds and remembers it. Folding is a click, never a hover: the
 * stage underneath is a drag surface and a hover-opened region at the left edge
 * eats drags.
 */
export function NavAreas({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const t = useTranslations('nav');
  const pathname = usePathname() || '';
  const { isAuthenticated } = useAuth();
  const { places } = useNavPlaces();
  const { folded, toggle } = useAreaCollapse();

  // Whether a row is a door this visitor can walk through — asked of the routing
  // that renders the page. A local board is the product rather than a teaser, so
  // while one is open the whole rail stays live and a durable action owns the gate.
  const onBoard = isStageRoute(pathname);
  const reachable = (href: string) => onBoard || hrefReachable(href, isAuthenticated);

  return (
    <div className="nav-section">
      <ActivePlace>
        {(active) => STAGES.map((stage) => {
          const rows = railRows(places, stage).map((row) => {
            const target = firstReachable(row.views, reachable);
            return { row, href: target?.href ?? '', open: target !== undefined && reachable(target.href) };
          });
          if (rows.length === 0) return null;
          // Dim, never absent: "a dim row is an invitation; a missing row is a secret."
          const earned = rows.some(({ open }) => open);
          const isOpen = !folded[stage];
          return (
            <div key={stage} className={`nav-stage${earned ? '' : ' nav-stage--dim'}`} data-stage={stage}>
              {!collapsed && (
                <button
                  type="button"
                  className="ui-eyebrow nav-stage__label"
                  onClick={() => toggle(stage)}
                  aria-expanded={isOpen}
                  aria-controls={`nav-stage-${stage}`}
                >
                  <span className="nav-stage__dot" aria-hidden="true" />
                  {t(`stage.${stage}`)}
                  {!earned && <em className="nav-stage__hint">{t('stage.notYet')}</em>}
                  <svg className="nav-stage__chev" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </button>
              )}
              <div id={`nav-stage-${stage}`} className="nav-stage__rows" hidden={!collapsed && !isOpen}>
                {rows.map(({ row, href, open }) => (
                  <NavRow
                    key={row.id}
                    href={href}
                    icon={row.icon}
                    label={t(row.labelKey)}
                    active={isActiveRow(row, active)}
                    lockedHint={open ? undefined : t('stage.lockHint')}
                    onNavigate={onNavigate}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </ActivePlace>
    </div>
  );
}
