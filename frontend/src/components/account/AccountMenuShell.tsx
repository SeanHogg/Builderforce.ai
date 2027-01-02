import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useEscapeLayer } from '@/lib/escapeLayers';
import { ACCOUNT_KEY } from '@/lib/shellKeys';
import { focusLeft, inMenuLayer, useOneOpen } from '@/components/navigation/useOpenMenu';
import { Icon } from '@/components/ui/Icon';
import { useMenuFocus } from '@/components/ui/useMenuFocus';
import type { AccountMenuRow } from './useAccountMenu';

/** Nothing but a press opens this menu. */
const pressedFor = () => true;

/** What a row of the menu says: its icon and name, then a hint and how many wait behind it. */
export function AccountMenuRowBody({ row }: { row: Pick<AccountMenuRow, 'icon' | 'label' | 'hint' | 'count'> }) {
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

/**
 * The account control's button and the menu it opens: open state, outside press, Escape and the keyboard. Who is signed in decides
 * what stands in both (`AccountMenu`, `GuestAccountMenu`). A link chosen in the menu closes it, whether or not it opens another page.
 * It is a dialog, not an ARIA menu: beside its links it holds a meter and the theme's buttons, which a `menu` may not.
 */
export function AccountMenuShell({ variant, label, title = label, current = false, trigger, onNavigate, children }: {
  /** Under its button; beside the rail it stands in; over the phone's bar. */
  variant: 'top' | 'rail' | 'bar';
  /** The button's name. */
  label: string;
  title?: string;
  /** The person is in My account: the page on screen is one of its places, or the World flew there. */
  current?: boolean | undefined;
  trigger: ReactNode;
  /** A page was chosen in the menu. */
  onNavigate?: (() => void) | undefined;
  /** What the open menu holds; `close` is for a row that is no link. */
  children: (close: () => void) => ReactNode;
}) {
  const t = useTranslations('accountMenu');
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const close = useCallback(() => setOpen(false), []);

  useOneOpen(open, close, pressedFor);
  useEscapeLayer(open, close);
  useMenuFocus(open, popoverRef, buttonRef, 'a[href], button:not(:disabled)', close);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event: globalThis.MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node) && !inMenuLayer(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const onChoose = (event: MouseEvent<HTMLElement>) => {
    if (!(event.target as Element).closest('a[href]')) return;
    close();
    onNavigate?.();
  };

  return (
    <div className={`account-menu${variant === 'top' ? '' : ` account-menu--${variant}`}`} ref={rootRef} onBlur={(event) => { if (focusLeft(event)) close(); }}>
      <button
        ref={buttonRef}
        type="button"
        className="account-menu__trigger"
        data-label={label}
        onClick={() => setOpen((value) => !value)}
        title={title}
        aria-label={label}
        aria-haspopup="dialog"
        aria-current={current || undefined}
        aria-expanded={open}
        aria-keyshortcuts={variant === 'rail' ? ACCOUNT_KEY : undefined}
      >
        {trigger}
      </button>
      {open && (
        <div ref={popoverRef} className="account-menu__popover" role="dialog" aria-label={t('menuLabel')} onClick={onChoose}>
          {children(close)}
        </div>
      )}
    </div>
  );
}
