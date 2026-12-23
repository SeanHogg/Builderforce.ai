import { memo, useSyncExternalStore, type ClipboardEvent, type KeyboardEvent, type RefObject } from 'react';
import { useDraftText, type ComposerDraftStore } from '@seanhogg/builderforce-brain-embedded';
import { useMentionAutocomplete, type UseMentionAutocompleteOptions } from '../mention/MentionAutocomplete';
import { useTicketAutocomplete, type UseTicketAutocompleteOptions } from '../mention/TicketAutocomplete';
import { useCommandAutocomplete, type CommandTypeaheadLabels } from '../mention/CommandAutocomplete';
import type { PromptOptionsCommands } from '../promptOptions/ActionsPane';
import { UNUSED_STORE } from './unusedDraftStore';
import { usePromptHistory } from './usePromptHistory';

/**
 * Where the composer's text comes from: a {@link ComposerDraftStore} (the box subscribes to it, the host never
 * re-renders on a key) or a controlled `value`/`onChange` pair (the host owns the text as React state). Exactly one.
 */
export type ComposerTextSource =
  | { draftStore: ComposerDraftStore; value?: undefined; onChange?: undefined }
  | { draftStore?: undefined; value: string; onChange: (value: string) => void };

const noop = () => undefined;
const subscribe = () => noop;
const interactive = () => true;
const serverRendered = () => false;

export type ComposerTextBoxProps = ComposerTextSource & {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  rows: number;
  placeholder: string;
  ariaLabel: string;
  disabled: boolean;
  submitOnEnter: boolean;
  /** A run is streaming (Alt+Enter holds the message for after it, where the host offers that). */
  running: boolean;
  /** The host offers an explicit "Queue for after". */
  canQueue: boolean;
  /** The gated submit / queue - stable identities: the box must not re-render because the frame did. */
  onSubmit: () => void;
  onQueue: () => void;
  onPaste: (e: ClipboardEvent<HTMLTextAreaElement>) => void;
  onFocus: () => void;
  onBlur: () => void;
  mentions: Pick<UseMentionAutocompleteOptions, 'participants' | 'onPick' | 'detail'> | undefined;
  tickets: Pick<UseTicketAutocompleteOptions, 'tickets' | 'onPick'> | undefined;
  /** The host's composer commands (the `/` menu's Actions tab) — the `/` typeahead. Absent ⇒ none. */
  commands: PromptOptionsCommands | undefined;
  /** Closes the @ and # pickers (the `/` one stays: a command is answered even mid-run). */
  pickersDisabled: boolean;
  mentionLabels: UseMentionAutocompleteOptions['labels'];
  ticketLabels: UseTicketAutocompleteOptions['labels'];
  commandLabels: CommandTypeaheadLabels | undefined;
  /** What the person sent in this chat, oldest first - Up / Down recall it (`useUserPromptHistory`). Absent ⇒ none. */
  historyEntries?: readonly string[];
};

const NO_HISTORY: readonly string[] = [];
const NO_PARTICIPANTS: UseMentionAutocompleteOptions['participants'] = [];
const NO_TICKETS: UseTicketAutocompleteOptions['tickets'] = [];

/**
 * The textarea and its `/`-command, @-mention and #-ticket typeahead - the ONLY part of the composer that depends on
 * the text, so the only part that re-renders per key. Its popups are absolutely placed against the prompt panel, so they
 * render beside the textarea here instead of in a slot of the frame (which would re-render the frame per key to fill it).
 * Each trigger is an adapter over ONE primitive (`useTriggerAutocomplete`); the open one shows its popup and has first
 * refusal of every key.
 */
function ComposerTextBoxInner(props: ComposerTextBoxProps) {
  const {
    textareaRef, rows, placeholder, ariaLabel, disabled, submitOnEnter, running, canQueue, onSubmit, onQueue, onPaste,
    onFocus, onBlur, mentions, tickets, commands, pickersDisabled, mentionLabels, ticketLabels, commandLabels, draftStore, onChange,
    historyEntries,
  } = props;
  const storeText = useDraftText(draftStore ?? UNUSED_STORE);
  const value = draftStore ? storeText : props.value ?? '';
  // A controlled textarea cannot retain input received before the host attaches
  // its change handler. Client-only surfaces start interactive on their first render.
  const hydrated = useSyncExternalStore(subscribe, interactive, serverRendered);
  const setValue = draftStore ? draftStore.set : onChange ?? noop;

  const command = useCommandAutocomplete({ textareaRef, value, setValue, commands, labels: commandLabels, disabled });
  const mention = useMentionAutocomplete({
    textareaRef, value, setValue, participants: mentions?.participants ?? NO_PARTICIPANTS,
    onPick: mentions?.onPick ?? noop, disabled: disabled || pickersDisabled || !mentions, labels: mentionLabels,
    detail: mentions?.detail,
  });
  const ticket = useTicketAutocomplete({
    textareaRef, value, setValue, tickets: tickets?.tickets ?? NO_TICKETS,
    onPick: tickets?.onPick ?? noop, disabled: disabled || pickersDisabled || !tickets, labels: ticketLabels,
  });
  // The tokens exclude each other (a trigger must start the text or follow whitespace), so at most one is open.
  const active = command.open ? command : ticket.open ? ticket : mention.open ? mention : null;
  const anyTrigger = !!commands || !!mentions || !!tickets;

  // Up / Down recall what the person sent earlier; an open popup owns the arrows, so history stands down for it.
  const history = usePromptHistory({ entries: historyEntries ?? NO_HISTORY, value, setValue, textareaRef, blocked: active !== null });

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (active?.onKeyDown(e)) return;
    if (history.onKeyDown(e)) return;
    // 229: the key an IME is still composing with (some engines leave `isComposing` false on it).
    if (submitOnEnter && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      history.reset();
      // Alt+Enter mid-run: hold it for after the run, where the host offers that.
      if (e.altKey && running && canQueue) onQueue();
      else onSubmit();
    }
  };

  return (
    <>
      {active?.popup}
      <textarea
        ref={textareaRef}
        className="bf-cmp-input"
        rows={rows}
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel}
        aria-autocomplete={anyTrigger ? 'list' : undefined}
        {...active?.inputAria}
        disabled={disabled || !hydrated}
        onChange={(e) => setValue(e.target.value)}
        onFocus={onFocus}
        onBlur={onBlur}
        onPaste={onPaste}
        onSelect={() => { command.onSelect(); mention.onSelect(); ticket.onSelect(); }}
        onKeyDown={onKeyDown}
      />
    </>
  );
}

export const ComposerTextBox = memo(ComposerTextBoxInner);
