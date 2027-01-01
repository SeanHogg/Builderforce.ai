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
 * it owns its own open state, its own outside-click and Escape handling, and its
 * own popover, so it can be dropped into a second header with no edits.
 */

import Link from 'next/link';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { AvatarFace } from '@/components/Avatar';
import { Icon } from '@/components/ui/Icon';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { useEscapeLayer } from '@/lib/escapeLayers';
import { ACCOUNT_KEY } from '@/lib/shellKeys';
import { useAccountMenu, type AccountMenuAppearance, type AccountMenuRow } from './useAccountMenu';

function RowBody({ row }: { row: AccountMenuRow }) {
  return (
    <>
      <Icon name={row.icon} size={17} className="ui-icon account-menu__row-icon" />
      <span className="account-menu__row-label">{row.label}</span>
      {row.hint && <span className="account-menu__row-hint">{row.hint}</span>}
      {row.count != null && (
        <span className="account-menu__row-count">{row.count > 99 ? '99+' : row.count}</span>
      )}
    </>
  );
}

/** Dark / Light / System — one segmented group, one choice, applied live. */
function AppearanceControl({ appearance }: { appearance: AccountMenuAppearance }) {
  return (
    <div className="account-menu__section account-menu__appearance">
      <span className="account-menu__appearance-label">{appearance.label}</span>
      <SegmentedControl
        block
        ariaLabel={appearance.label}
        value={appearance.value}
        onChange={appearance.onSelect}
        options={appearance.options.map((option) => ({ value: option.id, label: option.label, icon: option.icon }))}
      />
    </div>
  );
}

/**
 * `variant="rail"` is the same control seated at the bottom of the left rail: the
 * trigger is the Account row ("My account" with the name, workspace and plan in the open
 * menu, the face over "Account" on the icon rail) and the popover opens beside the rail. The
 * rows, badge and gates are the same one menu — there is no second account menu.
 */
export function AccountMenu({ variant = 'top', plan, extras }: {
  variant?: 'top' | 'rail';
  /** What follows the person's name and workspace in the rail's row. */
  plan?: ReactNode;
  /** The seat's own rows, listed first in the menu. */
  extras?: ReactNode;
}) {
  const t = useTranslations('accountMenu');
  const menu = useAccountMenu();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEscapeLayer(open, () => setOpen(false));
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  if (!menu) return null;

  const label = menu.totalCount > 0
    ? t('openWithCount', { name: menu.name, count: menu.totalCount })
    : t('open', { name: menu.name });

  return (
    <div className={`account-menu${variant === 'rail' ? ' account-menu--rail' : ''}`} ref={rootRef}>
      <button
        type="button"
        className="account-menu__trigger"
        data-label={label}
        onClick={() => setOpen((value) => !value)}
        title={label}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-keyshortcuts={variant === 'rail' ? ACCOUNT_KEY : undefined}
      >
        {/* `active` gives the face its deterministic colour rather than the
            elevated-surface fill — the menu it opens onto IS that surface, so an
            unfilled face would vanish into it. */}
        <AvatarFace
          name={menu.name}
          imageUrl={menu.imageUrl}
          count={menu.totalCount > 0 ? menu.totalCount : undefined}
          size={30}
          active
        />
        {variant === 'rail' ? (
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
      </button>

      {open && (
        <div className="account-menu__popover" role="menu" aria-label={t('menuLabel')}>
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
                <Link
                  key={row.id}
                  href={row.href}
                  role="menuitem"
                  className="account-menu__row"
                  onClick={() => setOpen(false)}
                >
                  <RowBody row={row} />
                </Link>
              ) : (
                <button
                  key={row.id}
                  type="button"
                  role="menuitem"
                  className={`account-menu__row${row.tone === 'danger' ? ' account-menu__row--danger' : ''}`}
                  onClick={() => {
                    row.onSelect?.();
                    setOpen(false);
                  }}
                >
                  <RowBody row={row} />
                </button>
              )))}
            </div>
            {section.id === 'settings' && <AppearanceControl appearance={menu.appearance} />}
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}


