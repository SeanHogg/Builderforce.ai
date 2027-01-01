/**
 * THE account control — the avatar in the top-right corner, and everything the
 * signed-in chrome used to spread across six buttons beside it.
 *
 * The badge on the avatar is the SUM of what is waiting (alerts + messages +
 * cart), so a person sees there is something for them without having to read a
 * row of icons; opening the menu breaks that number back down per row. The
 * chevron is there because an avatar alone reads as a picture, not a control.
 *
 * Self-gating (`useAccountMenu` returns null signed out) and layout-agnostic:
 * its shell owns the open state, the outside-click and Escape handling and the
 * popover, so it can be dropped into a second header with no edits.
 */

import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { AvatarFace } from '@/components/Avatar';
import { Icon } from '@/components/ui/Icon';
import { AccountAppearance } from './AccountAppearance';
import { AccountMenuRowBody as RowBody, AccountMenuShell } from './AccountMenuShell';
import { useAccountMenu } from './useAccountMenu';

/**
 * `variant="rail"` is the same control seated at the bottom of the left rail: the
 * trigger is the Account row ("My account" with the name, workspace and plan in the open
 * menu, the face over "Account" on the icon rail) and the popover opens beside the rail;
 * `variant="bar"` seats it at the end of the phone's bar. The
 * rows, badge and gates are the same one menu — there is no second account menu.
 */
export function AccountMenu({ variant = 'top', current, plan, extras, more, onNavigate }: {
  variant?: 'top' | 'rail' | 'bar';
  /** The person is in My account. */
  current?: boolean;
  /** What follows the person's name and workspace in the rail's row. */
  plan?: ReactNode;
  /** The seat's own rows, listed first in the menu. */
  extras?: ReactNode;
  /** More of them, before Appearance, which close the menu themselves. */
  more?: ((close: () => void) => ReactNode) | undefined;
  /** A page was chosen in the menu. */
  onNavigate?: (() => void) | undefined;
}) {
  const t = useTranslations('accountMenu');
  const menu = useAccountMenu();
  if (!menu) return null;

  const label = menu.totalCount > 0
    ? t('openWithCount', { name: menu.name, count: menu.totalCount })
    : t('open', { name: menu.name });

  return (
    <AccountMenuShell
      variant={variant}
      label={label}
      current={current}
      onNavigate={onNavigate}
      trigger={(
        <>
          {/* `active` gives the face its deterministic colour rather than the
              elevated-surface fill — the menu it opens onto IS that surface, so an
              unfilled face would vanish into it. */}
          <AvatarFace
            name={menu.name}
            imageUrl={menu.imageUrl}
            count={menu.totalCount > 0 ? menu.totalCount : undefined}
            size={variant === 'bar' ? 24 : 30}
            active
          />
          {variant !== 'top' ? (
            <>
              <span className="account-menu__short">{t('menuLabel')}</span>
              <span className="account-menu__who">
                <strong>{t('myAccount')}</strong>
                <small>{[menu.name, menu.workspace].filter(Boolean).join(', ')}{plan}</small>
              </span>
            </>
          ) : (
            <Icon name="chevron-down" size={14} className="ui-icon account-menu__chevron" />
          )}
        </>
      )}
    >
      {(close) => (
        <>
          <div className="account-menu__identity">
            <AvatarFace name={menu.name} imageUrl={menu.imageUrl} size={36} active />
            <span className="account-menu__identity-text">
              <strong>{menu.name}</strong>
              <span>{menu.email}</span>
            </span>
          </div>

          {extras}

          {menu.sections.map((section) => (
            <Fragment key={section.id}>
              <div className="account-menu__section">
                {section.rows.map((row) => (row.href ? (
                  <Link key={row.id} href={row.href} className="account-menu__row">
                    <RowBody row={row} />
                  </Link>
                ) : (
                  <button
                    key={row.id}
                    type="button"
                    className={`account-menu__row${row.tone === 'danger' ? ' account-menu__row--danger' : ''}`}
                    onClick={() => {
                      row.onSelect?.();
                      close();
                    }}
                  >
                    <RowBody row={row} />
                  </button>
                )))}
              </div>
              {section.id === 'settings' && <>{more?.(close)}<AccountAppearance /></>}
            </Fragment>
          ))}
        </>
      )}
    </AccountMenuShell>
  );
}
