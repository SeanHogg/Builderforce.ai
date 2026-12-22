// No `'use client'`: imported only by client components, so it is already on the client side of the boundary.

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import { Terminal } from '@/components/Terminal';
import { CopyButton } from '@/components/CopyButton';
import type { ConsoleFilter } from '@/lib/previewConsole';
import { useWorkspaceCommands, type BottomPanelTab } from '@/lib/workspace/workspaceCommands';
import { useIsMobile } from '@/lib/useIsMobile';
import { bottomPanelCopyText, bottomPanelHasCopyText } from './bottomPanelCopy';
import { ProblemsPanel } from './ProblemsPanel';
import { ProblemsStatusItem } from './WorkspaceStatusItems';
import { ConsolePanel } from './ConsolePanel';
import { useBuildFailures } from './useBuildFailures';
import { useConsoleEntries } from './useConsoleEntries';
import styles from './workspaceChrome.module.css';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';

const EXPANDED_HEIGHT = 240;
const BAR_HEIGHT = 34;
/** At or below this width the tab row's Copy is icon-only, so it does not scroll off behind the tabs. */
const NARROW_MAX_WIDTH = 480;

/** The Copy action's accessible name, per tab. */
const COPY_LABEL: Record<BottomPanelTab, 'copyTerminal' | 'copyProblems' | 'copyConsole'> = {
  terminal: 'copyTerminal', problems: 'copyProblems', console: 'copyConsole',
};

/**
 * The workspace's bottom panel. Closed, it is a status bar: whether the app is
 * running (`summary`, the host's), whether anything is wrong, and the Terminal
 * toggle — the preview starts by itself, so the terminal is something you open to
 * look into a problem, not a third of the screen held back from the app.
 *
 * Open, it is three tabs: the ONE interactive Terminal (the run, the checks, the
 * publish build and the shell share its scrollback), Problems (recorded build and
 * runtime failures) and Console (what the running preview logged). The tab row ends
 * with a Copy action for the tab showing (`bottomPanelCopy`), then the host's tools
 * (`tools`: the checks).
 * Every pane stays mounted so the terminal keeps its scrollback across tab changes.
 */
export function WorkspaceBottomPanel({ projectId, onTerminalReady, onTerminalInput, summary, trailing, tools, problemsHosted = false, barHosted = false }: {
  /** The layout shows the Problems count itself (the object panel's foot, `ProblemsFootItem`), so the bar draws none. */
  problemsHosted?: boolean;
  /**
   * The layout draws the closed bar's facts itself (the object panel: its address says the run state, its foot has Problems (n)
   * and Terminal), so closed there is no bar at all; the panes stay mounted and open on the layout's Terminal / Problems commands.
   */
  barHosted?: boolean;
  projectId: WorkspaceId;
  onTerminalReady: (write: (data: string) => void) => void | (() => void);
  onTerminalInput: (data: string) => void;
  /** The closed bar's standing facts, at its start (the run status). */
  summary?: ReactNode;
  /** The closed bar's host-specific facts, before the Terminal toggle (the canvas: the Brain's model line). */
  trailing?: ReactNode;
  /** The open panel's tools, at the end of its tab row (the checks). */
  tools?: ReactNode;
}) {
  const t = useTranslations('builderPanels');
  const [tab, setTab] = useState<BottomPanelTab>('terminal');
  const [expanded, setExpanded] = useState(false);
  const failures = useBuildFailures(projectId);
  const consoleEntries = useConsoleEntries(projectId);
  const [consoleFilter, setConsoleFilter] = useState<ConsoleFilter>('all');
  // The mounted terminal hands over its buffer reader; empty until the xterm has loaded.
  const readTerminal = useRef<() => string>(() => '');
  const [terminalReady, setTerminalReady] = useState(false);
  const onBufferReader = useCallback((read: () => string) => { readTerminal.current = read; setTerminalReady(true); }, []);
  const copyText = () => bottomPanelCopyText(tab, { readTerminal: () => readTerminal.current(), failures, consoleEntries, consoleFilter });
  const canCopy = bottomPanelHasCopyText(tab, { terminalReady, failures, consoleEntries, consoleFilter });
  // A phone-width tab row keeps the tabs; Copy shrinks to its icon (the accessible name stays).
  const narrow = useIsMobile(NARROW_MAX_WIDTH);

  useWorkspaceCommands(projectId, (command) => {
    if (command.type !== 'showPanel' && command.type !== 'togglePanel') return;
    if (command.type === 'togglePanel' && expanded && tab === command.panel) { setExpanded(false); return; }
    setTab(command.panel);
    setExpanded(true);
  });

  const open = (id: BottomPanelTab) => { setTab(id); setExpanded(true); };

  const tabs: Array<{ id: BottomPanelTab; label: string }> = [
    { id: 'terminal', label: t('terminal') },
    { id: 'problems', label: failures.length ? t('problemsCount', { count: failures.length }) : t('problems') },
    { id: 'console', label: consoleEntries.length ? t('consoleCount', { count: consoleEntries.length }) : t('console') },
  ];

  const pane = (id: BottomPanelTab) => ({
    flex: 1, minHeight: 0, minWidth: 0, width: '100%',
    display: expanded && tab === id ? 'flex' : 'none',
  } as const);

  return (
    <div
      style={{
        height: expanded ? EXPANDED_HEIGHT : barHosted ? 0 : BAR_HEIGHT,
        borderTop: expanded || !barHosted ? '1px solid var(--border-subtle)' : 'none',
        overflow: barHosted ? 'hidden' : undefined,
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
        background: 'var(--bg-deep)',
        transition: 'height 0.2s ease',
      }}
    >
      <div data-testid="workspace-bottom-bar" hidden={barHosted && !expanded} style={{ display: barHosted && !expanded ? 'none' : 'flex', alignItems: 'stretch', minHeight: BAR_HEIGHT - 1, borderBottom: expanded ? '1px solid var(--border-subtle)' : 'none', background: 'var(--bg-elevated)', flexShrink: 0, overflowX: 'auto' }}>
        {expanded ? (
          <div role="tablist" aria-label={t('panelLabel')} style={{ display: 'flex', alignItems: 'stretch' }}>
            {tabs.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => open(id)}
                style={{
                  padding: '6px 12px', border: 0, background: 'none', cursor: 'pointer', whiteSpace: 'nowrap',
                  color: tab === id ? 'var(--text-primary)' : 'var(--text-muted)',
                  borderBottom: `2px solid ${tab === id ? 'var(--accent)' : 'transparent'}`,
                  fontSize: 'var(--font-size-small)', fontWeight: 600,
                }}
              >
                {label}
              </button>
            ))}
          </div>
        ) : barHosted ? null : (
          <>
            {summary}
            {!problemsHosted && <ProblemsStatusItem count={failures.length} onOpen={() => open('problems')} />}
          </>
        )}
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {expanded ? (
            <>
              {narrow ? (
                <span className={styles.panelCopyIcon}>
                  <CopyButton bare disabled={!canCopy} ariaLabel={t(COPY_LABEL[tab])} getText={copyText} />
                </span>
              ) : (
                <CopyButton compact disabled={!canCopy} ariaLabel={t(COPY_LABEL[tab])} getText={copyText} />
              )}
              {tools}
            </>
          ) : barHosted ? null : trailing}
        </div>
        <button
          type="button"
          className={styles.statusItem}
          onClick={() => setExpanded((was) => !was)}
          aria-expanded={expanded}
          aria-label={t(expanded ? 'collapse' : 'expand')}
          title={t(expanded ? 'collapse' : 'expand')}
        >
          {!expanded && <Icon name="code" size={14} />}
          {!expanded && t('terminal')}
          <Icon name={expanded ? 'chevron-down' : 'arrow-up'} size={13} />
        </button>
      </div>
      <div role="tabpanel" style={pane('terminal')}>
        <Terminal onReady={onTerminalReady} onInput={onTerminalInput} onBufferReader={onBufferReader} />
      </div>
      <div role="tabpanel" style={pane('problems')}>
        <div style={{ flex: 1, minHeight: 0 }}>
          <ProblemsPanel projectId={projectId} failures={failures} />
        </div>
      </div>
      <div role="tabpanel" style={pane('console')}>
        <div style={{ flex: 1, minHeight: 0, minWidth: 0 }}>
          <ConsolePanel projectId={projectId} entries={consoleEntries} filter={consoleFilter} onFilterChange={setConsoleFilter} />
        </div>
      </div>
    </div>
  );
}
