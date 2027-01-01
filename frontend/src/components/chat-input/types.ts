import type { ChatModeVocabulary } from '@/lib/brain/useChatModeCopy';
import type { ReactNode } from 'react';
import type { ChatModelOptions, ChatModelSelection, ComposerAttachment, ComposerOptions, ComposerSuggestion, InferenceModeGate, ModelIdentityContext, PromptOptionsFailover, PromptOptionsSessionAgents, QueuedTurns } from '@seanhogg/builderforce-brain-ui';
import type { ContextUsage, DirectedRecipient, TicketTag } from '@seanhogg/builderforce-brain-embedded';
import type { BrainEffort, ChatMode } from '@/lib/brain';
import type { TemplateEntry } from '@/lib/templates/contract';

export interface ChatInputAttachment {
  key: string;
  name: string;
  type: string;
}

/** A host-supplied row in the composer's `+` menu, drawn after Upload and Add context. */
export interface ComposerAddMenuItem {
  id: string;
  icon: ReactNode;
  label: string;
  onSelect: () => void;
}

/** One fixed suggestion: a chip above an empty composer, or a row leading the starting
 *  points. The ONE shape, owned by brain-ui's `SuggestionRow`. */
export type { ComposerSuggestion };

/**
 * The composer's STARTING POINTS — the searchable catalogue (`PromptUseCaseCatalog`),
 * opened from the `+` menu and drawn inside the box, above the text. The same on every
 * prompt; the host only says what picking an entry does.
 */
export interface ComposerStarters {
  /** The entry the person picked. The catalogue closes itself. */
  onSelect: (entry: TemplateEntry) => void;
  /** The `+` row's label, when the host words it (the canvas names its phase). */
  label?: string;
  /** A section leading the list (the canvas phase's own starters). */
  lead?: { heading: string; items: readonly ComposerSuggestion[] };
  /** Groups to draw first. */
  preferCategory?: (category: string) => boolean;
}

export interface ChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder?: string;
  /** Accessible name when it should differ from the visible placeholder. */
  ariaLabel?: string;
  disabled?: boolean;
  /** Send button label/title. */
  submitLabel?: string;
  /**
   * When true, a run is in flight: the Send button is replaced by a Stop button
   * that calls {@link onStop}. Requires `onStop` to render (otherwise the Send
   * button shows as before). Lets the user interrupt a streaming reply.
   */
  running?: boolean;
  /** Interrupt the in-flight run (shown as a Stop button while `running`). */
  onStop?: () => void;
  /** The live run's Pause / Resume beside Stop (`useRunPause` of the run store). Absent ⇒ no Pause. */
  pause?: import('@seanhogg/builderforce-brain-embedded').RunPauseControl;
  /**
   * The explicit "queue for after" beside Send while a run streams: hold what is in the box
   * and send it when the run finishes. Without it, Send mid-run steers the live run (or, for a
   * host with a held queue of its own, is the queue). Alt+Enter and a button in the composer.
   */
  onQueue?: () => void;
  /** What the person sent in this chat, oldest first (`useUserPromptHistory`): Up / Down in the box recall it. */
  historyEntries?: readonly string[];
  /**
   * Whether Send mid-run STEERS the live run (true) or holds the message for after it (false).
   * The host derives it from the same predicate its turn door decides with; absent, a host
   * that gave `onQueue` is taken to steer.
   */
  sendSteers?: boolean;
  /**
   * Turns the user typed while a run was in flight and this composer is holding
   * (the host's `useChatTurns`). Listed above the input as the shared
   * `QueuedTurnChips`, each removable — the same chips on every surface.
   */
  queued?: Pick<QueuedTurns<string>, 'items' | 'remove'>;
  /** Number of rows for the text area. Default 2. */
  rows?: number;
  /** If false, Enter does not submit (send only via button). Default true. */
  submitOnEnter?: boolean;
  /** Show + attach artifacts button and call onAttach when file selected. */
  onAttach?: (file: File) => void | Promise<void>;
  /**
   * When set, the `+` button becomes a Claude-style menu with an "Add context"
   * item that invokes this (e.g. attach a project/page reference). Needs `onAttach`
   * for the menu to render (Upload lives in the same menu).
   */
  onAddContext?: () => void;
  /** When set, the `+` menu shows a "Browse the web" toggle bound to this state. */
  webBrowsing?: boolean;
  onWebBrowsingChange?: (on: boolean) => void;
  /** When set, a `/` options menu exposes an Effort selector bound to this state. */
  effort?: BrainEffort;
  onEffortChange?: (effort: BrainEffort) => void;
  /** The host's answer-token floor (the canvas never sends below its own ceiling) —
   *  the Effort copy then states the budget the request really carries. */
  effortMinAnswerTokens?: number;
  /** When set, the `/` options menu shows a "Thinking" toggle bound to this state. */
  thinking?: boolean;
  onThinkingChange?: (on: boolean) => void;
  /** When `onExecutionStepsChange` is set, the `/` options menu shows a "Show execution steps" toggle bound to this state. */
  executionSteps?: boolean;
  onExecutionStepsChange?: (on: boolean) => void;
  /** When set, the `/` options menu shows an "Account settings" link to this href. */
  accountSettingsHref?: string;
  /** Model routing for the next turn, shown and changed in the `/` menu. A named
   *  model is sent as a strict pin. */
  modelSelection?: ChatModelSelection;
  modelOptions?: ChatModelOptions;
  onModelSelectionChange?: (selection: ChatModelSelection) => void;
  /** PRD 51 D3: the person's failover preference, mounted in the Agents tab as brain-ui's one
   *  `FailoverControl`. The web chat and the Canvas both pass it; omit it only where the host has no per-user preference (guest). */
  failover?: PromptOptionsFailover;
  /**
   * This composer's id on its surface — the key a banner beside it opens ITS `/` menu
   * with (brain-ui's `requestComposerMenu`: "Download a local model", "Pick a model").
   * Omit on a surface with no such banner; no request then reaches this composer.
   */
  composerId?: string;
  /** Whether the viewer has an account (default false, so a surface with an account must pass it). `false` (the guest panel) gives the `/` menu's Agents tab its signed-out state: no Builderforce pool, no Status or Spent tabs. */
  signedIn?: boolean;
  /** The Canvas session whose app team (workforce agents running in this tab) the Agents tab lists. Omit where there is none. */
  agentSessionId?: string;
  /** Who has a job in the open session and who can be given one, for the Agents tab. Omit where sessions have no agents. */
  sessionAgents?: PromptOptionsSessionAgents | undefined;
  /**
   * The first-run gate when the HOST owns it (brain-ui `useInferenceModeGate`) because
   * it also starts turns itself — the guest panel's landing prompt passes the same gate
   * as Send, and the question shows in this composer for both. Omit otherwise.
   */
  modeGate?: InferenceModeGate;
  /** The model the gateway will actually use while the selection is `auto`, when
   *  the host knows it — so the menu names what is running, not just "Auto". */
  effectiveModel?: string;
  /** Who is reading: the routing product funding their turns, and whether the gateway
   *  would accept a pin from them. A viewer who may not pin is named by product rather
   *  than by upstream model, and the `/` menu says why instead of offering a dead list.
   *  Comes from `useModelIdentity()` — never re-derived per surface. */
  modelIdentity?: ModelIdentityContext;
  /**
   * Conversation mode for this turn — Chat (answer it) or Work (open it, staff it,
   * dispatch it). Shown and changed in the `/` menu, and named on its trigger: this
   * is the setting that decides whether a turn can leave real work behind, so it is
   * readable without opening anything but does not cost the action row a control.
   */
  chatMode?: ChatMode;
  onChatModeChange?: (mode: ChatMode) => void;
  /** Which words this surface uses for the modes (Ask / Build beside a project being built). */
  modeVocabulary?: ChatModeVocabulary;
  /** Persistent memory for this conversation, shown and changed in the `/` menu. */
  memoryEnabled?: boolean;
  onMemoryChange?: (on: boolean) => void;
  /** Why memory is unusable right now — the `/` menu states it rather than offering
   *  a toggle that would do nothing. */
  memoryUnavailableReason?: string;
  /**
   * Consolidate / fork THIS chat, shown in the `/` menu (never as pills in the
   * action row — they are inert for most of a chat's life and would crowd out Send
   * on a narrow panel). Needs both handlers to render.
   */
  canConsolidate?: boolean;
  consolidating?: boolean;
  forking?: boolean;
  onConsolidate?: () => void;
  onFork?: () => void;
  /** When set, the `/` options menu toggles auto-approval of tool actions. */
  autoMode?: boolean;
  onAutoModeChange?: (on: boolean) => void;
  /**
   * The composer `/` commands (`/starter-kit`, `/help` …): the `/` typeahead and the menu's Actions tab.
   * Absent ⇒ none: only the Brain panel gives them (a line starting with `/` is then an ordinary message).
   */
  commands?: ComposerOptions['commands'];
  /** A null report remains visible but disabled until the chat has content. */
  getDiagnostics?: (() => string | Promise<string>) | null;
  /** Show brain storm (ideation) icon — link to /brainstorm or callback. */
  showBrainIcon?: boolean;
  /** Show voice (dictate) button. Uses browser Speech Recognition when available. */
  showVoice?: boolean;
  /** The composer's attachment chips (`conv.attachmentChips`): shown the moment a file is
   *  attached, uploading behind the chip, or failed with the reason. Send waits for them. */
  pendingAttachments?: readonly ComposerAttachment[];
  onRemoveAttachment?: (key: string) => void;
  /** Optional content rendered right-aligned below the input row (e.g. agent-connection status). */
  secondaryContent?: ReactNode;
  /** Host controls in the shared panel above the text field. */
  above?: ReactNode;
  /**
   * Invited chat participants (agents + humans). When non-empty the composer gets
   * an @-mention typeahead: typing `@` opens a picker; choosing one calls
   * {@link onMention} (wire to the recipient choice) and clears the `@query`.
   */
  mentionables?: DirectedRecipient[];
  /** Called when a participant is picked from the @-mention typeahead. */
  onMention?: (recipient: DirectedRecipient) => void;
  /**
   * Available tickets that can be #tagged. When non-empty the composer gets
   * a #tag typeahead: typing `#` opens a picker; choosing one calls
   * {@link onTicketTag} and clears the `#query`.
   */
  ticketables?: TicketTag[];
  /** Called when a ticket is picked from the #tag typeahead. */
  onTicketTag?: (ticket: TicketTag) => void;
  /** Who answers / what is addressed ("Acting as", capability, "To", scope) — they ride in the tool row, after `+` and `/`. Each should self-hide until it has something to say. */
  contextControls?: ReactNode;
  /** How full the model's context was on the last turn (`conv.contextUsage`) — the
   *  shared composer's context meter. Omitted ⇒ no meter. */
  contextUsage?: ContextUsage | null;
  /** Extra rows for the `+` menu — host actions that belong with "add to this turn". */
  addMenuItems?: readonly ComposerAddMenuItem[];
  /** Starting points: a `+` row that opens the catalogue inside the box. */
  starters?: ComposerStarters;
  /**
   * Fixed next steps, drawn as chips above the text while the box is EMPTY and nothing is
   * running. A fixed list on purpose — offering one costs no model call.
   */
  suggestions?: readonly ComposerSuggestion[];
  /**
   * The `/` menu's Status tab (plan, meters, 30-day spend & savings, Evermind) — the
   * shared tab, built from the signed-in session. `projectId` names the project whose
   * Evermind it reads (omitted ⇒ none). `null` ⇒ no Status tab: a surface with no
   * account behind it (a guest panel).
   */
  account?: { projectId: number | null } | null;
  className?: string;
  /**
   * Change this to any new value to focus the composer and put the caret at the
   * end of the text. Used when something else seeds the composer (e.g. picking a
   * capability), so the seeded line reads as a sentence to finish rather than a
   * finished message to send.
   */
  focusToken?: number;
}
