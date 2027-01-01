/**
 * <SurfaceTabs> — a strip of view tabs over the panel each one shows. The Evermind console
 * and Rovr's side panel use it. The strip is the design system's `IconBar`: every tab is an
 * icon, and the one on show is icon + text.
 *
 * Its first job — the Evermind console:
 * The console's four working surfaces (teach / test / check / maintain) were stacked
 * vertically, which made the panel a scroll marathon in which "Replace the model" sat
 * a page and a half below the state it was meant to repair. They are four separate
 * JOBS on the same model, not four steps of one — so they get four tabs.
 *
 * The always-true state (version, learned count, quarantine, the on/off switches)
 * stays OUTSIDE the strip: it is the context every tab is read against, and hiding it
 * behind a tab would mean an operator could be replacing a model without seeing that
 * it is quarantined.
 *
 * A tab can carry a badge, which is how a failing readiness check stays visible from
 * the other three tabs — a refusal you can only see while standing on the tab that
 * found it is a refusal you will forget.
 */
import type { ReactNode } from 'react';
import { IconBar } from '@builderforce/design-system/react';
import { C } from '../evermind/consoleStyles';

export interface SurfaceTab {
  /** Stable id — also the state key the console persists selection under. */
  id: string;
  label: string;
  /** Registry icon name. Without one the tab always shows its label. */
  icon?: string;
  /** Optional count/marker shown on the tab (e.g. "2" findings, "!" refused). */
  badge?: string;
  /** How the badge reads: a problem, or neutral information. */
  badgeTone?: 'bad' | 'info';
  content: ReactNode;
}

export interface SurfaceTabsProps {
  tabs: SurfaceTab[];
  activeId: string;
  onSelect: (id: string) => void;
  /** Accessible name for the strip (localized by the host). */
  label: string;
  /** Namespace for the generated ids, so two consoles on one page never collide. */
  idPrefix: string;
  /** Host classes — a side panel makes the strip + panel fill its height. */
  className?: string;
  panelClassName?: string;
}

function TabBadge({ text, tone }: { text: string; tone: SurfaceTab['badgeTone'] }) {
  const bad = tone === 'bad';
  return (
    <span
      aria-hidden
      style={{
        fontSize: '0.62rem', fontWeight: 700, lineHeight: 1.6,
        minWidth: 16, textAlign: 'center', padding: '0 5px', borderRadius: 999,
        color: bad ? C.danger : C.text2,
        border: `1px solid ${bad ? C.danger : C.border}`,
      }}
    >
      {text}
    </span>
  );
}

export function SurfaceTabs({ tabs, activeId, onSelect, label, idPrefix, className, panelClassName }: SurfaceTabsProps) {
  // An unknown `activeId` shows the first tab.
  const active = tabs.find((t) => t.id === activeId) ?? tabs[0];

  return (
    <div className={['bf-tabs', className].filter(Boolean).join(' ')}>
      <IconBar
        label={label}
        value={active?.id ?? null}
        onPick={onSelect}
        items={tabs.map((tab) => ({
          id: tab.id,
          label: tab.label,
          icon: tab.icon,
          badge: tab.badge && <TabBadge text={tab.badge} tone={tab.badgeTone} />,
          domId: `${idPrefix}-tab-${tab.id}`,
          controls: `${idPrefix}-panel-${tab.id}`,
        }))}
      />

      {active && (
        <div
          id={`${idPrefix}-panel-${active.id}`}
          role="tabpanel"
          aria-labelledby={`${idPrefix}-tab-${active.id}`}
          tabIndex={0}
          className={['bf-tabs__panel', panelClassName].filter(Boolean).join(' ')}
        >
          {active.content}
        </div>
      )}
    </div>
  );
}
