/**
 * SlideOutPanel â€” the canonical overlay for the app.
 *
 * CONVENTION (app-wide): a centered modal dialog is reserved for TERMINAL /
 * DESTRUCTIVE approvals only â€” irreversible confirmations like "Delete", "Remove",
 * "Disconnect", "Cancel subscription". EVERYTHING ELSE (forms, editors, detail
 * views, creation flows, settings, pickers) uses this slide-out side panel: it
 * adapts to mobile far better than a modal, doesn't trap the viewport, and keeps
 * the underlying context visible. When you reach for a modal, ask "is this a
 * terminal destructive approval?" â€” if not, use SlideOutPanel.
 */

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { PanelCloseButton } from './PanelCloseButton';
import { usePanelAnchor } from './usePanelAnchor';
import { useEscapeLayer } from '@/lib/escapeLayers';
import { usePanelGrip } from './usePanelGrip';
import {
  PanelWidthControl,
  resolvePanelWidth as resolveWidth,
  usePanelWidth,
  type PanelWidth,
} from './panelWidthControl';

export type { PanelWidth };

export interface SlideOutPanelTab {
  id: string;
  label: string;
  /** When set, the tab carries a danger dot and this is its accessible description (e.g. "1 failed"). */
  alert?: string;
}

export interface SlideOutPanelProps {
  open: boolean;
  inPlace?: boolean;
  onClose: () => void;
  /** Panel title (optional). */
  title?: React.ReactNode;
  /** The dialog's accessible name, for a `title` that is not a plain string. */
  ariaLabel?: string;
  /**
   * Where this panel sits â€” rendered above the title in mono, small, muted.
   * A panel over a board has no page breadcrumb of its own, so it carries one.
   */
  crumb?: React.ReactNode;
  /**
   * The panel's INDEX COLUMN (Â§3.4). A destination's sub-views become a vertical
   * list down the panel's left edge rather than a horizontal tab bar â€” fourteen
   * items fit vertically and a tab bar cannot hold them.
   */
  index?: React.ReactNode;
  /** Optional tabs; when provided, activeTabId and onTabChange control which tab is active. */
  tabs?: SlideOutPanelTab[];
  activeTabId?: string;
  onTabChange?: (tabId: string) => void;
  /**
   * Rendered between the title block and `headerActions`, taking the header's
   * remaining width â€” e.g. the founder's-journey stage switcher. The title
   * block stops stretching to fill the header when this is present, so the
   * two share the row instead of the switcher being squeezed to its content.
   */
  headerCenter?: React.ReactNode;
  /** Header actions (e.g. buttons) rendered after title. */
  headerActions?: React.ReactNode;
  /** Main content. */
  children: React.ReactNode;
  /** One of the three named widths, or a raw CSS length for an unported surface. */
  width?: PanelWidth | string;
  /**
   * Turns on the reader's width control and names where the choice is kept.
   * Omit it and the panel keeps exactly the width the caller asked for â€” which
   * is right for a short confirmation sheet, and wrong for a destination.
   */
  widthStorageKey?: string;
  /**
   * A CSS custom-property NAME (e.g. `--seat-security`) to tint this panel with.
   *
   * The panel's owner is a fact the panel already has and the reader does not:
   * a rule along the header in the owning seat's hue is how "this is Security's
   * page" is said without a sentence. A variable name rather than a colour so a
   * call site cannot introduce a twelfth hue â€” `lib/seats.ts` owns the palette.
   */
  accentVar?: string;
  /** Which edge the drawer docks to. Default 'right'. Use 'left' when the Brain
   *  (which is right-docked) needs a companion work panel on the opposite side. */
  side?: 'left' | 'right';
  /**
   * Base stacking order (the overlay sits here, the drawer one above). Default 9998
   * clears the app chrome. Raise it only to stack a panel ABOVE another overlay that
   * already claims a higher layer â€” e.g. the board's ticket drawer sits at 10002/3,
   * so a panel opened from inside it would otherwise render underneath.
   */
  zIndex?: number;
  /**
   * A CSS length (e.g. `420px`): where this panel's LEFT edge may sit, so it opens
   * BESIDE something instead of over it â€” the Brain dock, on a board. Anchored, the
   * scrim covers only the area right of it, `sheet` is capped and `wide` takes the rest;
   * `full` (and a phone) still cover everything. Omit it and nothing changes.
   */
  anchorStart?: string;
  /** Told whether the panel is currently anchored â€” so what sits beside it can stay live. */
  onAnchoredChange?: (anchored: boolean) => void;
}

const overlayStyle: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
};

export function SlideOutPanel({
  open,
  inPlace = false,
  onClose,
  title,
  ariaLabel,
  crumb,
  index,
  tabs,
  activeTabId,
  onTabChange,
  headerCenter,
  headerActions,
  children,
  width = 'sheet',
  widthStorageKey,
  accentVar,
  side = 'right',
  zIndex = 9998,
  anchorStart,
  onAnchoredChange,
}: SlideOutPanelProps) {
  const tCommon = useTranslations('common');
  const tPanel = useTranslations('slideOutPanel');
  const drawerRef = useRef<HTMLDivElement>(null);
  const { effectiveWidth, showControl: showWidthControl, chooseWidth } = usePanelWidth(widthStorageKey, width);
  // Portal to <body> so the fixed drawer escapes ancestor stacking contexts
  // (e.g. the app `.shell` has `position: relative; z-index: 1`, which would
  // otherwise trap the drawer below the fixed footer regardless of its z-index).
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  // Â§2.5: "Closes on `Esc` and on scrim click" â€” the innermost open panel only.
  useEscapeLayer(open && !inPlace, onClose);

  const anchor = usePanelAnchor({ open: open && !inPlace, anchorStart, width: effectiveWidth, onAnchoredChange });
  // The grip sits on the edge that faces the stage: the left of a right-docked panel,
  // the right of one docked left or anchored beside the Brain.
  const gripEdge = anchor.anchored || side === 'left' ? 'right' : 'left';
  const grip = usePanelGrip({
    drawerRef,
    edge: gripEdge,
    anchored: anchor.anchored,
    value: effectiveWidth as PanelWidth,
    onChange: chooseWidth,
  });
  const dockedLeft = anchor.anchored || side === 'left';

  if (!open || !mounted) return null;

  const content = <>
        {tabs != null && tabs.length > 0 && (
          <div
            role="tablist"
            style={{
              display: 'flex',
              borderBottom: '1px solid var(--border-subtle)',
              flexShrink: 0,
              overflowX: 'auto',
            }}
          >
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`slide-tab-${t.id}`}
                aria-selected={activeTabId === t.id}
                aria-label={t.alert ? `${t.label}, ${t.alert}` : undefined}
                tabIndex={activeTabId === t.id ? 0 : -1}
                onClick={() => onTabChange?.(t.id)}
                style={{
                  padding: '10px 16px',
                  fontSize: 'var(--font-size-small)',
                  border: 'none',
                  background: 'none',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  borderBottom: `2px solid ${activeTabId === t.id ? 'var(--coral-bright)' : 'transparent'}`,
                  color: activeTabId === t.id ? 'var(--coral-bright)' : 'var(--text-muted)',
                  fontWeight: activeTabId === t.id ? 600 : 400,
                }}
              >
                {t.label}
                {t.alert && (
                  <span
                    aria-hidden
                    style={{ display: 'inline-block', width: 7, height: 7, marginLeft: 6, borderRadius: 'var(--radius-full)', background: 'var(--danger)' }}
                  />
                )}
              </button>
            ))}
          </div>
        )}
        {/* Index column beside the body, not above it â€” Â§3.4. Fourteen sub-views
            fit down the left edge; a horizontal bar cannot hold them. That holds
            at `wide`/`full`, but `sheet` (or any width on a phone) narrows this
            row below the point a fixed-width column and a body can coexist â€”
            the row measures the DRAWER's `slide-panel` container (not the
            viewport, same reasoning as `.ui-panel-body`) and flips to a top
            strip the index scrolls horizontally instead, in globals.css. */}
        <div className="slide-panel-body-row">
          {index != null && (
            <div className="slide-panel-index">
              {index}
            </div>
          )}
          {/* `.ui-panel-body` carries the size container (Â§3.4): a destination
              in here measures the PANEL, not the viewport, which is the only
              breakpoint that means anything inside a viewport-relative panel. */}
          <div className="ui-panel-body">
            {children}
          </div>
        </div>
  </>;
  if (inPlace) return <div className="slide-panel-in-place">{headerCenter}{headerActions}{content}</div>;

  return createPortal(
    <>
      <div
        className="slide-panel-overlay"
        role="presentation"
        onClick={onClose}
        style={{ ...overlayStyle, ...anchor.scrimStyle, zIndex }}
        aria-hidden
      />
      <div
        ref={drawerRef}
        className="slide-panel-drawer"
        role="dialog"
        // Anchored beside the Brain, the thing next to the panel is LIVE â€” the dialog
        // is not modal, so a screen reader can still reach the composer it sits beside.
        aria-modal={anchor.anchored ? undefined : 'true'}
        data-anchored={anchor.anchored ? 'true' : undefined}
        aria-label={ariaLabel ?? (typeof title === 'string' ? title : tCommon('panel'))}
        style={{
          position: 'fixed',
          top: 0,
          ...(dockedLeft ? { left: 0 } : { right: 0 }),
          bottom: 0,
          width: resolveWidth(effectiveWidth),
          maxWidth: '100%',
          ...anchor.drawerStyle,
          ...(dockedLeft
            ? { borderRight: '1px solid var(--border-subtle)', boxShadow: '8px 0 24px rgba(0,0,0,0.2)' }
            : { borderLeft: '1px solid var(--border-subtle)', boxShadow: '-8px 0 24px rgba(0,0,0,0.2)' }),
          zIndex: zIndex + 1,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* The resize grip â€” only where the three widths exist (`showWidthControl`), so a
            phone and a short confirmation sheet have none. */}
        {showWidthControl && (
          <div
            className="slide-panel-grip"
            data-edge={gripEdge}
            aria-label={tPanel('resize')}
            aria-valuetext={tCommon(`panelWidth.${effectiveWidth as PanelWidth}`)}
            {...grip}
          />
        )}
        {(title != null || headerActions != null) && (
          <div
            className="slide-panel-header"
            style={{
              borderBottom: '1px solid var(--border-subtle)',
              // The owning seat's hue as a rule along the top of the header â€”
              // the one place a panel can say WHOSE page this is without
              // spending a line of copy on it.
              ...(accentVar ? { borderTop: `2px solid var(${accentVar})` } : null),
              flexShrink: 0,
            }}
          >
            <div className="slide-panel-header__row">
              {/* The lead group is the title block alone now that the close
                  button has moved to the corner, so a header with only actions
                  renders no empty track for it. */}
              {(title != null || crumb != null) && (
                <div className="slide-panel-header__lead">
                  <div style={{ minWidth: 0 }}>
                    {crumb != null && (
                      <div className="ui-eyebrow" style={{ color: accentVar ? `var(${accentVar})` : 'var(--text-muted)' }}>{crumb}</div>
                    )}
                    {title != null && (
                      <div style={{ fontWeight: 700, fontSize: 'var(--font-size-card-title)', color: 'var(--text-primary)' }}>{title}</div>
                    )}
                  </div>
                </div>
              )}
              {/* The founder's-journey stage switcher (or any page's own
                  header-center control) â€” centered in the header row via the
                  grid's equal `1fr` lead/trail tracks, at every panel width
                  down to `slide-panel-header`'s own narrow breakpoint, where
                  it drops to its own centered row instead (globals.css). */}
              {headerCenter != null && (
                <div className="slide-panel-header__center">{headerCenter}</div>
              )}
              <div className="slide-panel-header__trail">
                {/* Actions first: an action (e.g. the project switcher) is
                    something to USE, while the width control and the close
                    button are chrome around the panel itself â€” chrome sits
                    outermost, nearest the edge. */}
                {headerActions}
                {/* The reader's escape hatch â€” the thing a full-screen page
                    used to be. Widening never navigates and never remounts
                    the stage. */}
                {showWidthControl && (
                  <PanelWidthControl value={effectiveWidth as PanelWidth} onChange={chooseWidth} />
                )}
                {/* Last in the row â€” the top-right corner, where every panel
                    in the app keeps its way out (`PanelCloseButton`). */}
                <PanelCloseButton onClose={onClose} />
              </div>
            </div>
          </div>
        )}
        {content}
      </div>
    </>,
    document.body,
  );
}
