import { useEffect, type RefObject } from 'react';
import { bareKey } from '@/lib/bareKey';
import { ACCOUNT_KEY, TOWN_KEYS, WORLD_KEY } from '@/lib/shellKeys';

const ROW_KEYS = new Set([WORLD_KEY, ...TOWN_KEYS, ACCOUNT_KEY]);

/**
 * World (0), the towns (1 to 5) and the account (6) from the keyboard. The key chooses the row that announces it
 * (`aria-keyshortcuts`), so it does what a click there does, and nothing where this person has no such row.
 */
export function useMenuKeys(menu: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const key = bareKey(event);
      if (key === null || !ROW_KEYS.has(key)) return;
      const row = menu.current?.querySelector<HTMLElement>(`[aria-keyshortcuts="${key}"]`);
      if (!row) return;
      // On a phone's width the rail is not drawn, and neither would be the menu its row opens.
      if (row.hasAttribute('aria-haspopup') && row.checkVisibility?.() === false) return;
      event.preventDefault();
      // What opens a menu keeps the keyboard, so the next Tab is in it.
      if (row.hasAttribute('aria-haspopup')) row.focus();
      row.click();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [menu]);
}
