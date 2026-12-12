import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  buildModelItems,
  byoModelIds,
  DEFAULT_MODEL_IDENTITY,
  modelInUse,
  planAgentFlow,
  type Effort,
} from '@seanhogg/builderforce-brain-embedded';
import { promptOptionsLabels, type PromptOptionsLabels } from './types';
import { usePopover } from '../popover/usePopover';
import type {
  PromptOptionsAutoMode,
  PromptOptionsMemory,
  PromptOptionsMode,
  PromptOptionsSession,
} from './ModePane';
import type { PromptOptionsModel } from './ModelPane';
import type { PromptOptionsInferenceMode } from '../inferenceMode/types';
import { ActionsPane, type PromptOptionsCommands } from './ActionsPane';
import { AgentsPane } from './AgentsPane';
import type { PromptOptionsAgents } from './agentsTypes';
import { flowChipLabel } from './agentFlowView';
import { useViewerTier } from './useViewerTier';

export type {
  PromptOptionsAutoMode,
  PromptOptionsMemory,
  PromptOptionsMode,
  PromptOptionsModeChoice,
  PromptOptionsSession,
} from './ModePane';
export type { PromptOptionsModel } from './ModelPane';
export type { PromptOptionsCommands } from './ActionsPane';
export type { PromptOptionsInferenceMode } from '../inferenceMode/types';
export type { PromptOptionsAgents } from './agentsTypes';

export interface PromptOptionsMenuProps {
  labels?: Partial<PromptOptionsLabels>;
  disabled?: boolean;
  mode?: PromptOptionsMode;
  memory?: PromptOptionsMemory;
  autoMode?: PromptOptionsAutoMode;
  /** Consolidate / fork this chat. Omit on a surface with no chat behind it. */
  session?: PromptOptionsSession;
  effort?: Effort;
  onEffortChange?: (effort: Effort) => void;
  /** What a level really costs at this host's current state (answer/thinking budgets). */
  describeEffort?: (effort: Effort) => string;
  thinking?: boolean;
  onThinkingChange?: (on: boolean) => void;
  describeThinking?: (on: boolean) => string;
  /** "Show execution steps" — the person's ONE choice, the same on every Brain surface. */
  executionSteps?: boolean;
  onExecutionStepsChange?: (on: boolean) => void;
  model?: PromptOptionsModel;
  /**
   * The mode a model pick moves with it (Hybrid · Local only · Specific). It is no longer a control in the menu: picking a
   * model from the Agents tab's list applies it (`inferenceModeForModelPick`).
   */
  inferenceMode?: PromptOptionsInferenceMode;
  /** The Agents tab's account state, installed agents, Agent Flow policy and coordinator. */
  agents?: PromptOptionsAgents;
  /**
   * A host's request to OPEN the menu on a tab (e.g. a "Download a local model" remedy
   * sending the person to the Model tab). Each new `token` opens it once; the same token
   * again does nothing, so a re-render never re-opens a menu the person closed.
   */
  openOn?: PromptOptionsOpenRequest;
  /**
   * Host-owned account / usage / Evermind details for the Status tab. The menu
   * never fetches billing itself — each host already has its own plan snapshot.
   * Omit on a surface with nothing to show besides `onAccountSettings`.
   */
  status?: ReactNode;
  /** The Spend tab: its name and body (the composer wires `WorkSpendPanel`). Absent ⇒ no tab. */
  spend?: { label: string; content: ReactNode };
  /** The composer commands for the Actions tab, rendered from brain-embedded's `/help` model. Absent ⇒ no tab. */
  commands?: PromptOptionsCommands;
  /** Host actions shown above the slash commands. */
  menuActions?: readonly { id: string; label: string; disabled?: boolean; onChoose: () => void }[];
  onAccountSettings?: () => void;
  className?: string;
}

const EFFORT_LEVELS: Effort[] = ['quick', 'balanced', 'thorough'];
const EFFORT_ICON: Record<Effort, string> = { quick: '🏃', balanced: '⚖️', thorough: '🎯' };
const EFFORT_LABEL: Record<Effort, 'effortQuick' | 'effortBalanced' | 'effortThorough'> = {
  quick: 'effortQuick',
  balanced: 'effortBalanced',
  thorough: 'effortThorough',
};

export type PromptOptionsTab = 'agents' | 'effort' | 'actions' | 'status' | 'spend';

/** A part of the Agents tab a request can scroll to and focus: the coordinator's model list, or its failover control (the `failover_off` remedy). */
export type ComposerMenuSection = 'coordinator' | 'failover';

/** Open the `/` menu on `tab`; bump `token` for each new request. */
export interface PromptOptionsOpenRequest {
  tab: PromptOptionsTab;
  token: number;
  /** Scroll to and focus this part of the tab once it is open. */
  section?: ComposerMenuSection;
}

/**
 * The composer's `/` control: everything that shapes the NEXT TURN — the mode it
 * runs in, whether it remembers, whether actions auto-apply, run shaping (effort,
 * thinking), the model in use and the model picker, the composer commands (Actions),
 * plus account status. One
 * affordance, shared by every BuilderForce prompt surface (web Brain, Creation
 * Canvas, the VS Code webview).
 *
 * The popover is tabbed (Agents, Effort, Actions, Status, Spent - Status and Spent only with an account) so the user is not scrolling
 * a single mixed list to find the setting they opened the menu for. The trigger
 * still states the two consequential ones (the armed mode, the model in use) so
 * nothing has to be opened to read what will happen.
 *
 * Self-gating: renders nothing until a host wires at least one section.
 */
export function PromptOptionsMenu({
  labels: labelOverrides,
  disabled = false,
  mode,
  memory,
  autoMode,
  session,
  effort,
  onEffortChange,
  describeEffort,
  thinking,
  onThinkingChange,
  describeThinking,
  executionSteps,
  onExecutionStepsChange,
  model,
  inferenceMode,
  agents,
  openOn,
  status,
  spend,
  commands,
  menuActions,
  onAccountSettings,
  className,
}: PromptOptionsMenuProps) {
  const labels = useMemo(() => promptOptionsLabels(labelOverrides), [labelOverrides]);
  const { open, toggle, close, show, rootRef } = usePopover<HTMLDivElement>();
  const [tab, setTab] = useState<PromptOptionsTab>('agents');
  const openTab = openOn?.tab;
  const openToken = openOn?.token;
  // The token this menu mounted with was answered before it existed — only NEWER ones open it.
  const handledToken = useRef(openToken);
  const openSection = openOn?.section;
  // The section the last request named, held until its control has taken focus (or the menu closes).
  const [focusSection, setFocusSection] = useState<ComposerMenuSection | undefined>(undefined);
  useEffect(() => {
    if (openToken === undefined || !openTab || openToken === handledToken.current) return;
    handledToken.current = openToken;
    setTab(openTab);
    setFocusSection(openSection);
    show();
  }, [openToken, openTab, openSection, show]);
  // Clear only a SET section: an unconditional `setFocusSection(undefined)` queues an update React may not bail out of
  // eagerly, which re-rendered the menu on the composer's first keystroke (renderCounts.test.tsx).
  useEffect(() => { if (!open && focusSection) setFocusSection(undefined); }, [open, focusSection]);
  const sectionFocused = useCallback(() => setFocusSection(undefined), []);

  const identity = model?.identity ?? DEFAULT_MODEL_IDENTITY;
  const tier = useViewerTier(agents?.signedIn ?? true, identity);
  const items = useMemo(() => (model ? buildModelItems(model.options, labels, identity) : []), [model, labels, identity]);
  const modelInUseNow = useMemo(
    () => (model ? modelInUse(model.selection, items, labels, model.effective, identity) : null),
    [model, items, labels, identity],
  );
  // Signed out there is no Builderforce pool, so an unpinned "Auto" is not the product's name: say nothing rather than that.
  const inUse = agents && tier === 'signedOut' && model?.selection.mode === 'auto' ? null : modelInUseNow;
  // The Flow chip: what the plan will do, named on the trigger beside the mode (Work mode only - Chat has no roles).
  const flowChip = useMemo(() => {
    if (!agents?.flow || !agents.onFlowChange || mode?.value === 'chat') return null;
    const installed = agents.installed ?? [];
    const plan = planAgentFlow(installed, agents.flow, tier, byoModelIds(items));
    return flowChipLabel({ plan, policy: agents.flow, agents: installed, labels, ...(inUse ? { modelName: inUse.name } : {}) });
  }, [agents, mode?.value, tier, items, labels, inUse]);

  const hasAgentsTab = !!(mode || memory || autoMode || session || model || agents);
  const hasEffortTab = !!(onEffortChange || onThinkingChange || onExecutionStepsChange);
  // Signed out there is no account behind either tab, so neither is offered.
  const accountless = !!agents && tier === 'signedOut';
  const hasStatusTab = !accountless && !!(status || onAccountSettings);
  const hasSpendTab = !accountless && !!spend;
  const hasActionsTab = !!commands || !!menuActions?.length;

  // Nothing wired ⇒ no control (the component decides its own visibility).
  if (!hasAgentsTab && !hasEffortTab && !hasActionsTab && !hasStatusTab && !hasSpendTab) return null;

  const activeMode = mode?.choices.find((choice) => choice.value === mode.value);
  // The trigger names what is ARMED — the mode first, because it decides whether this
  // turn may dispatch real work, then the flow and the model that will run it.
  const title = [
    labels.options,
    activeMode && `${labels.mode}: ${activeMode.label}`,
    flowChip,
    inUse && `${labels.modelInUse}: ${inUse.name}`,
  ].filter(Boolean).join(' · ');

  const tabs: { id: PromptOptionsTab; label: string }[] = [];
  if (hasAgentsTab) tabs.push({ id: 'agents', label: labels.agentsTab });
  if (hasEffortTab) tabs.push({ id: 'effort', label: labels.effort });
  if (hasActionsTab) tabs.push({ id: 'actions', label: labels.actionsTab });
  if (hasStatusTab) tabs.push({ id: 'status', label: labels.status ?? 'Status' });
  if (hasSpendTab && spend) tabs.push({ id: 'spend', label: spend.label });
  const activeTab = tabs.some((entry) => entry.id === tab) ? tab : tabs[0]!.id;

  return (
    <div ref={rootRef} className={['bf-pmenu', className].filter(Boolean).join(' ')}>
      <button
        type="button"
        className={`bf-pmenu__trigger${open ? ' is-open' : ''}`}
        disabled={disabled}
        title={title}
        aria-label={title}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggle}
      >
        <span className="bf-pmenu__slash" aria-hidden="true">/</span>
        {activeMode && <span className="bf-pmenu__mode">
          {activeMode.icon && <span aria-hidden="true">{activeMode.icon}</span>}
          {activeMode.label}
        </span>}
        {flowChip && <span className="bf-pmenu__flow">{flowChip}</span>}
        {inUse && <span className="bf-pmenu__model">{inUse.name}</span>}
      </button>

      {open && (
        <div className="bf-pmenu__pop bf-pmenu__pop--tabs" role="dialog" aria-label={labels.options}>
          <div className="bf-pmenu__tabs" role="tablist" aria-label={labels.options}>
            {tabs.map((entry) => (
              <button
                key={entry.id}
                type="button"
                role="tab"
                id={`bf-pmenu-tab-${entry.id}`}
                aria-selected={entry.id === activeTab}
                aria-controls={`bf-pmenu-pane-${entry.id}`}
                className={`bf-pmenu__tab${entry.id === activeTab ? ' is-active' : ''}`}
                onClick={() => setTab(entry.id)}
              >
                {entry.label}
              </button>
            ))}
          </div>

          <div
            className="bf-pmenu__pane"
            role="tabpanel"
            id={`bf-pmenu-pane-${activeTab}`}
            aria-labelledby={`bf-pmenu-tab-${activeTab}`}
          >
            {activeTab === 'agents' && (
              <AgentsPane
                labels={labels}
                agents={agents}
                mode={mode}
                memory={memory}
                autoMode={autoMode}
                session={session}
                model={model}
                identity={identity}
                inUse={inUse}
                inferenceMode={inferenceMode}
                focusSection={focusSection}
                onSectionFocused={sectionFocused}
                close={close}
              />
            )}

            {activeTab === 'effort' && (
              <>
                {onEffortChange && EFFORT_LEVELS.map((level) => (
                  <button
                    key={level}
                    type="button"
                    role="radio"
                    aria-checked={effort === level}
                    className={`bf-pmenu__item${effort === level ? ' is-active' : ''}`}
                    onClick={() => onEffortChange(level)}
                  >
                    <span className="bf-pmenu__ico" aria-hidden="true">{EFFORT_ICON[level]}</span>
                    <span className="bf-pmenu__lbl">
                      {labels[EFFORT_LABEL[level]]}
                      {describeEffort && <span className="bf-pmenu__desc">{describeEffort(level)}</span>}
                    </span>
                    <span className="bf-pmenu__check" aria-hidden="true">{effort === level ? '✓' : ''}</span>
                  </button>
                ))}

                {onThinkingChange && (
                  <>
                    {onEffortChange && <div className="bf-pmenu__sep" />}
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={!!thinking}
                      className={`bf-pmenu__item${thinking ? ' is-active' : ''}`}
                      onClick={() => onThinkingChange(!thinking)}
                    >
                      <span className="bf-pmenu__ico" aria-hidden="true">💭</span>
                      <span className="bf-pmenu__lbl">
                        {labels.thinking}
                        {describeThinking && <span className="bf-pmenu__desc">{describeThinking(!!thinking)}</span>}
                      </span>
                      <span className="bf-pmenu__hint">{thinking ? labels.on : labels.off}</span>
                      <span className="bf-pmenu__check" aria-hidden="true">{thinking ? '✓' : ''}</span>
                    </button>
                  </>
                )}

                {onExecutionStepsChange && (
                  <>
                    {(onEffortChange || onThinkingChange) && <div className="bf-pmenu__sep" />}
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={!!executionSteps}
                      className={`bf-pmenu__item${executionSteps ? ' is-active' : ''}`}
                      onClick={() => onExecutionStepsChange(!executionSteps)}
                    >
                      <span className="bf-pmenu__ico" aria-hidden="true">🪜</span>
                      <span className="bf-pmenu__lbl">{labels.executionSteps}</span>
                      <span className="bf-pmenu__hint">{executionSteps ? labels.on : labels.off}</span>
                      <span className="bf-pmenu__check" aria-hidden="true">{executionSteps ? '✓' : ''}</span>
                    </button>
                  </>
                )}
              </>
            )}

            {activeTab === 'actions' && menuActions?.map(action => (
              <button key={action.id} type="button" className="bf-pmenu__item" disabled={action.disabled}
                onClick={() => { action.onChoose(); close(); }}>
                <span className="bf-pmenu__lbl">{action.label}</span>
              </button>
            ))}
            {activeTab === 'actions' && commands && <ActionsPane commands={commands} labels={labels} close={close} />}

            {activeTab === 'status' && (
              <div className="bf-pmenu__status">
                {status}
                {onAccountSettings && (
                  <button
                    type="button"
                    className="bf-pmenu__item"
                    onClick={() => { close(); onAccountSettings(); }}
                  >
                    <span className="bf-pmenu__ico" aria-hidden="true">⚙️</span>
                    <span className="bf-pmenu__lbl">{labels.accountSettings}</span>
                  </button>
                )}
              </div>
            )}

            {activeTab === 'spend' && spend && <div className="bf-pmenu__status">{spend.content}</div>}
          </div>
        </div>
      )}
    </div>
  );
}
