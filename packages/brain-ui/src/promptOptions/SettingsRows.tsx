/** Under the agent list: the two settings of the next turn (auto-approve, memory) and the actions on the conversation. */
import type { ReactNode } from 'react';
import type { PromptOptionsAutoMode, PromptOptionsMemory, PromptOptionsSession } from './modeTypes';
import type { PromptOptionsLabels } from './types';

const ActionIcon = ({ children }: { children: ReactNode }) => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">{children}</svg>
);
const ICON_STROKE = { stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
/* Consolidate = collapse the conversation inward into a compact summary. */
const IconConsolidate = () => <ActionIcon><path d="M2 5.5 4.5 8 2 10.5M14 5.5 11.5 8 14 10.5M6.5 3v10M9.5 3v10" {...ICON_STROKE} /></ActionIcon>;
/* Fork = branch the conversation into a new one (git-branch glyph). */
const IconFork = () => (
  <ActionIcon>
    <circle cx="4" cy="3.5" r="1.5" fill="currentColor" /><circle cx="4" cy="12.5" r="1.5" fill="currentColor" /><circle cx="12" cy="3.5" r="1.5" fill="currentColor" />
    <path d="M4 5v6M4 8h4.5A3.5 3.5 0 0 0 12 4.5V5" {...ICON_STROKE} />
  </ActionIcon>
);

/** One on/off setting. With an `unavailableReason` it is inert, off, and says why. */
function SettingRow({ label, detail, enabled, unavailableReason, onChange }: {
  label: string;
  detail?: string;
  enabled: boolean;
  unavailableReason?: string;
  onChange: (on: boolean) => void;
}) {
  const on = enabled && !unavailableReason;
  const line = unavailableReason ?? detail;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      disabled={!!unavailableReason}
      className="bf-pmenu__item bf-agents__setting"
      title={unavailableReason}
      onClick={() => onChange(!enabled)}
    >
      <span className="bf-pmenu__lbl">
        {label}
        {line && <span className="bf-pmenu__desc">{line}</span>}
      </span>
      <span className={`bf-agents__toggle${on ? ' is-on' : ''}`} aria-hidden="true" />
    </button>
  );
}

/** One action on the conversation; both need a chat that can be summarized. */
function SessionAction({ icon, label, hint, ready, busy, unavailable, onRun }: {
  icon: ReactNode;
  label: string;
  hint: string;
  ready: boolean;
  busy: boolean;
  /** Said as the tooltip while the chat is not ready. */
  unavailable: string;
  onRun: () => void;
}) {
  return (
    <button
      type="button"
      disabled={!ready || busy}
      className="bf-pmenu__item"
      title={ready ? undefined : unavailable}
      onClick={onRun}
    >
      <span className="bf-pmenu__ico" aria-hidden="true">{icon}</span>
      <span className="bf-pmenu__lbl">
        {label}
        <span className="bf-pmenu__desc">{hint}</span>
      </span>
    </button>
  );
}

export interface SettingsRowsProps {
  labels: PromptOptionsLabels;
  memory?: PromptOptionsMemory;
  autoMode?: PromptOptionsAutoMode;
  session?: PromptOptionsSession;
  /** Close the menu after an action that ends the visit. */
  close: () => void;
}

export function SettingsRows({ labels, memory, autoMode, session, close }: SettingsRowsProps) {
  if (!memory && !autoMode && !session) return null;
  return (
    <div className="bf-agents__settings">
      {autoMode && (
        <SettingRow label={labels.autoMode} detail={autoMode.description ?? labels.autoModeHint} enabled={autoMode.enabled} onChange={autoMode.onChange} />
      )}
      {memory && (
        <SettingRow
          label={labels.memory}
          detail={memory.describe?.(memory.enabled)}
          enabled={memory.enabled}
          unavailableReason={memory.unavailableReason}
          onChange={memory.onChange}
        />
      )}
      {session && (
        <>
          {(memory || autoMode) && <div className="bf-pmenu__sep" />}
          <div className="bf-pmenu__group">{labels.conversation}</div>
          <SessionAction
            icon={<IconConsolidate />}
            label={session.consolidating ? labels.consolidating : labels.consolidate}
            hint={labels.consolidateHint}
            ready={session.canConsolidate}
            busy={!!session.consolidating}
            unavailable={labels.sessionUnavailable}
            onRun={() => { session.onConsolidate(); close(); }}
          />
          <SessionAction
            icon={<IconFork />}
            label={session.forking ? labels.forking : labels.fork}
            hint={labels.forkHint}
            ready={session.canConsolidate}
            busy={!!session.forking}
            unavailable={labels.sessionUnavailable}
            onRun={() => { session.onFork(); close(); }}
          />
        </>
      )}
    </div>
  );
}
