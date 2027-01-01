import { CANVAS_NEW_ROUTE } from '@/lib/canvas/canvasHost';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { BrandLockup } from '@/components/BrandLockup';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ThemeToggleButton } from '@/components/ThemeToggleButton';
import { PUBLIC_NAV, destTitleKey } from '@/lib/publicDestinations';
import { learnColumns, productColumns, type PublicMenuColumn, type PublicMenuRow } from '@/lib/publicMenus';
import { seatHueVar } from '@/lib/seats';
import { isNavItemActive } from '@/lib/nav';
import { rendersAppShell } from '@/lib/shellRouting';
import { useKeepWorkOffer } from '@/lib/useKeepWorkOffer';
import { useMobileNav } from '@/lib/useMobileNav';
import { useDismissOnOutsidePress } from '@/lib/useDismissable';
import { Icon } from '@/components/ui/Icon';
import { HeaderCartButton } from './HeaderCartButton';

/**
 * Horizontal top-of-page navigation for marketing / public pages (PRD 21 §11.4.6).
 *
 * It is a RENDERER of the registry, not a fourth list: the Product mega-menu is
 * `REFERENCE_DOMAINS` / `REFERENCE_FOUNDATIONS` from `navGroups`, which is the
 * same array the features page and the app rail read. A marketing page therefore
 * cannot describe a capability under a name the product does not use.
 *
 * Two corrections it carries, both from the 2026-08-09 operator review:
 *
 *  1. **No `Home` item.** The logo already is home; a separate entry was the
 *     second way to do the one thing every logo in every product does.
 *  2. **The primary CTA opens the canvas, not a signup form.** The board is real,
 *     local-first and theirs before an account exists (`/create/new` is in
 *     `GUEST_APP_PATTERNS`, so a signed-out visitor gets the operator shell and a
 *     genuine session). A wall in front of a product that works without one
 *     spends the acquisition cost on the form instead of on the product.
 *
 * Agents are gone from the bar too — an agent is a marketplace *listing* whose
 * purchase writes a roster row (§11.5), so it is a family inside Marketplace and
 * never a destination of its own.
 *
 * Desktop: brand · inline links with hover/focus mega-menus · auth CTAs.
 * Mobile: brand · hamburger → full-screen drawer with the same links stacked.
 */

// One active-link matcher shared with the Sidebar — no drift between surfaces.
const isActive = (pathname: string, href: string) =>
  isNavItemActive(pathname, { href, exactMatch: href === '/' });

function MegaLink({ row, onNavigate }: { row: PublicMenuRow; onNavigate?: () => void }) {
  const t = useTranslations();
  return (
    <Link href={row.href} className="mh-mega-link" onClick={onNavigate}>
      <span
        className="mh-mega-link-icon"
        aria-hidden="true"
        style={{ '--seat': `var(${seatHueVar(row.seat)})` } as React.CSSProperties}
      >
        <Icon source={row.icon} size={18} />
      </span>
      <span className="mh-mega-link-body">
        <strong>{t(row.titleKey)}</strong>
        <small>{t(row.taglineKey)}</small>
      </span>
    </Link>
  );
}

/**
 * A mega-menu: one column per group, each a projection of `PUBLIC_DESTINATIONS`.
 *
 * ONE component for both menus, because "Learn is the same way" — Product ▾ and
 * Learn ▾ differ only in which columns they read, and building the second one by
 * hand as a flat list of links is exactly why they stopped matching.
 *
 * The column heading carries its stage dot, so the public menu teaches the same
 * Idea → Make → Run vocabulary the signed-in rail uses. Somebody who reads the
 * marketing menu and then signs up finds the shape they were shown.
 */
/**
 * How many grid tracks a column takes.
 *
 * The registry is not balanced and should not be forced to be: Run owns eight
 * business seats while Idea owns two, because that is the truth about the
 * product. Rendering that truth as one 8-deep column beside two 2-deep ones
 * gave a menu with a long ragged leg. A column wider than five rows takes two
 * tracks and flows its rows down them instead — the shape follows the content
 * rather than the content being trimmed to fit the shape.
 */
const MAX_ROWS_PER_TRACK = 5;
const tracksFor = (rows: number) => Math.min(2, Math.max(1, Math.ceil(rows / MAX_ROWS_PER_TRACK)));

function MegaMenu({
  columns,
  footNoteKey,
  onNavigate,
}: {
  columns: PublicMenuColumn[];
  footNoteKey: string;
  onNavigate?: () => void;
}) {
  const t = useTranslations();
  const tracks = columns.reduce((total, { rows }) => total + tracksFor(rows.length), 0);

  return (
    <div className="mh-mega" style={{ '--mega-tracks': tracks } as React.CSSProperties}>
      {columns.map((column) => (
        <div
          key={column.key}
          className="mh-mega-col"
          style={{
            '--stage': `var(${column.stageVar})`,
            '--track-span': tracksFor(column.rows.length),
          } as React.CSSProperties}
        >
          <h4 className="mh-mega-head">
            <i aria-hidden="true" />
            {t(column.headingKey)}
          </h4>
          <div className="mh-mega-rows">
            {column.rows.map((row) => (
              <MegaLink key={row.id} row={row} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
      ))}
      {/* The promise the whole IA rests on, said once where a reader can check
          it: these are real URLs signed out and panels over your board signed
          in. One implementation, two shells. */}
      <p className="mh-mega-foot">{t(footNoteKey)}</p>
    </div>
  );
}

type MenuId = 'product' | 'learn';

/**
 * A top-level menu and the panel it opens.
 *
 * The menu used to be CSS-only — `:hover` / `:focus-within` on the wrapper, with
 * the panel offset `6px` below the trigger. Two things were wrong with that, and
 * both were reported from the running app:
 *
 *  1. **The gap ate the pointer.** Six pixels of nothing sat between the trigger
 *     and the panel, and `:hover` is false in a gap — so moving down towards an
 *     item closed the menu before the pointer reached it. The panel is flush now
 *     and its breathing room is padding INSIDE it, which is hoverable.
 *  2. **Clicking did nothing, and neither did a keyboard or a touchscreen.** A
 *     hover-only menu has no open state to speak of: the button carried
 *     `aria-haspopup` and no `aria-expanded`, because there was nothing to
 *     expand. It is a real disclosure now — click to toggle, Escape to close,
 *     click-outside to close — and hover still opens it for a pointer, so the
 *     fast path is unchanged for the people who had one.
 */
function MegaTrigger({
  id, label, open, onOpen, onClose, active, children,
}: {
  id: MenuId;
  label: string;
  open: boolean;
  onOpen: (id: MenuId) => void;
  onClose: () => void;
  active?: boolean;
  children: React.ReactNode;
}) {
  const panelId = useId();
  const itemRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Whether the CURRENT open state came from a mouse hover rather than a click.
  // A hover-opened menu closes when the pointer leaves; a clicked one stays put
  // until a press outside or Escape — and a click on a menu the pointer already
  // opened pins it rather than slamming it shut under the cursor.
  const hoverOpened = useRef(false);

  useEffect(() => {
    if (open) return;
    hoverOpened.current = false;
    // Closing with focus INSIDE the panel (Escape from a link) hands focus back
    // to the trigger, so a keyboard user is not dropped onto <body>.
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused !== buttonRef.current && itemRef.current?.contains(focused)) {
      buttonRef.current?.focus();
    }
  }, [open]);

  return (
    <div
      ref={itemRef}
      className="mh-item has-menu"
      data-open={open || undefined}
      // Hover is JS as well, and only for a real mouse. CSS `:hover` stuck "on"
      // after a tap and `:focus-within` outlived Escape, so a menu stayed visible
      // that its own state said was shut and `aria-expanded` lied. One open
      // state now, and the stylesheet reads only `data-open`.
      onPointerEnter={(event) => {
        if (event.pointerType !== 'mouse' || open) return;
        hoverOpened.current = true;
        onOpen(id);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse' && open && hoverOpened.current) onClose();
      }}
      // Tabbing past the last link leaves the menu; it closes behind the focus.
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null;
        if (open && next && !event.currentTarget.contains(next)) onClose();
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        className={`mh-link mh-trigger${active ? ' active' : ''}`}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          if (open && hoverOpened.current) { hoverOpened.current = false; return; }
          if (open) onClose(); else onOpen(id);
        }}
      >
        {label}
        <svg className="mh-caret" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
      </button>
      <div id={panelId} className="mh-panel mh-panel-wide">{children}</div>
    </div>
  );
}

export default function MarketingHeader() {
  const pathname = usePathname() || '';
  const { open, openNav, closeNav } = useMobileNav();
  const [menu, setMenu] = useState<MenuId | null>(null);
  const navRef = useRef<HTMLElement | null>(null);

  const closeMenu = useCallback(() => setMenu(null), []);
  const openMenu = useCallback((id: MenuId) => setMenu(id), []);

  // A menu that only closes on its own trigger is a menu that follows you around
  // the page. Escape and a press outside are the two exits every disclosure owes —
  // through the ONE shared dismiss hook rather than a hand-rolled listener pair.
  useDismissOnOutsidePress(navRef, menu !== null, closeMenu);

  // Following a link inside the panel must leave it shut behind you.
  useEffect(() => { setMenu(null); }, [pathname]);

  const t = useTranslations('marketingNav');
  // Destination titles resolve by FULL path, because a row's copy lives either
  // under `burnrateMarketing.domains.*` (the nine translated domain explainers)
  // or under `marketingNav.dest.*`. `destTitleKey` decides which; the renderer
  // does not need to know, and cannot get it wrong.
  const tRoot = useTranslations();
  // Sign In is offered by more than this header, so the copy lives in `common.*`. The primary
  // CTA does NOT: it is the canvas offer, and it is this header's own.
  const tc = useTranslations('common');

  // "Open the canvas" is an invitation into the product, so it has nothing to
  // say to somebody already standing in it: this header also renders inside the
  // operator shell, over the pages a signed-out visitor may see (AppShell).
  const inProduct = rendersAppShell(pathname, false);

  // The same offer as the signed-out account menu's. A marketing page keeps its "Open the canvas"
  // invitation, whatever board this browser holds.
  const offer = useKeepWorkOffer(inProduct);
  const offerClass = `mh-cta${offer.keeping ? ' mh-cta-keep' : ''}`;

  return (
    <header className="mh">
      <div className="mh-inner">
        {/* Brand. This IS the Home link — there is no second one. The mark and
            the glow come from `BrandLockup`, shared with the Studio bar so the
            two cannot drift; `.mh-brand` still owns this bar's spacing. */}
        <BrandLockup href="/" label={t('home')} className="mh-brand" onClick={closeNav}>
          <span className="mh-brand-name">Builderforce.ai</span>
          <span className="mh-brand-badge">{t('beta')}</span>
        </BrandLockup>

        {/* Desktop nav */}
        <nav className="mh-nav" aria-label={t('primaryNav')} ref={navRef}>
          <MegaTrigger
            id="product"
            label={t('product')}
            open={menu === 'product'}
            onOpen={openMenu}
            onClose={closeMenu}
            active={pathname.startsWith('/product')}
          >
            <MegaMenu columns={productColumns()} footNoteKey="marketingNav.megaFoot" onNavigate={closeMenu} />
          </MegaTrigger>

          <MegaTrigger id="learn" label={t('learn')} open={menu === 'learn'} onOpen={openMenu} onClose={closeMenu}>
            <MegaMenu columns={learnColumns()} footNoteKey="marketingNav.megaFootLearn" onNavigate={closeMenu} />
          </MegaTrigger>

          {PUBLIC_NAV.map((l) => (
            <Link key={l.id} href={l.marketingHref} className={`mh-link${isActive(pathname, l.marketingHref) ? ' active' : ''}`}>
              {tRoot(destTitleKey(l))}
            </Link>
          ))}
        </nav>

        {/* Right side: theme + auth CTAs (desktop), hamburger (mobile). The canvas's
            own doors out (Invite, Publish, the overflow) live in its bottom command
            bar now, not here — see `CreationCanvas.tsx`'s `handoffChrome`. */}
        <div className="mh-right">
          <HeaderCartButton className="mh-cart" />
          <ThemeToggleButton />
          <Link href="/login" className="mh-signin">{tc('signIn')}</Link>
          {inProduct
            ? <Link href={offer.href} {...offer.press} className={offerClass}>{tc(offer.labelKey)}</Link>
            : <Link href={CANVAS_NEW_ROUTE} className="mh-cta">{t('openCanvas')}</Link>}
          <button type="button" className="mh-hamburger" onClick={open ? closeNav : openNav} aria-label={t('toggleMenu')} aria-expanded={open}>
            {open ? (
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="6" y1="6" x2="18" y2="18" /><line x1="18" y1="6" x2="6" y2="18" /></svg>
            ) : (
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" /></svg>
            )}
          </button>
        </div>
      </div>

      {/* Mobile drawer — the same columns, stacked. A phone gets the whole map
          too: the drawer used to flatten Product into one undifferentiated list,
          which is the version of the menu that taught nobody the arc. */}
      <div className={`mh-drawer${open ? ' open' : ''}`}>
        {[...productColumns(), ...learnColumns()].map((column) => (
          <div key={column.key} className="mh-drawer-group">
            <div className="mh-drawer-group-label" style={{ '--stage': `var(${column.stageVar})` } as React.CSSProperties}>
              {tRoot(column.headingKey)}
            </div>
            {column.rows.map((row) => (
              <Link
                key={row.id}
                href={row.href}
                className="mh-drawer-link mh-drawer-sub"
                onClick={closeNav}
                style={{ '--seat': `var(${seatHueVar(row.seat)})` } as React.CSSProperties}
              >
                <Icon source={row.icon} size={17} /> {tRoot(row.titleKey)}
              </Link>
            ))}
          </div>
        ))}

        {PUBLIC_NAV.map((l) => (
          <Link key={l.id} href={l.marketingHref} className={`mh-drawer-link${isActive(pathname, l.marketingHref) ? ' active' : ''}`} onClick={closeNav}>
            {tRoot(destTitleKey(l))}
          </Link>
        ))}

        <div className="mh-drawer-cta">
          <Link href="/login" className="mh-signin" onClick={closeNav}>{tc('signIn')}</Link>
          {inProduct
            ? <Link href={offer.href} {...offer.press} className={offerClass} onClick={closeNav}>{tc(offer.labelKey)}</Link>
            : <Link href={CANVAS_NEW_ROUTE} className="mh-cta" onClick={closeNav}>{t('openCanvas')}</Link>}
        </div>
      </div>
      {open && <div className="mh-drawer-backdrop" onClick={closeNav} aria-hidden="true" />}
    </header>
  );
}
