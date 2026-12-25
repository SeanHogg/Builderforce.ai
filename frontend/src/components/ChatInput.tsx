import { useCallback, useMemo, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { BrainComposer, QueuedTurnChips, type BrainComposerLabels, type ComposerAddMenuItem as SharedAddMenuItem } from '@seanhogg/builderforce-brain-ui';
import { Icon } from '@/components/ui/Icon';
import { useAssistantGate } from '@/lib/academic/useAssistantGate';
import { AssessmentGateNotice } from './chat-input/ComposerNotices';
import { useComposerStarters } from './chat-input/useComposerStarters';
import { useBrainComposerLabels } from '@/lib/brain/useBrainComposerLabels';
import { useCopyToClipboard } from '@/lib/useCopyToClipboard';
import { useComposerAccount } from './chat-input/useComposerAccount';
import { useComposerOptions } from './chat-input/useComposerOptions';
import { useMentionPersonalityDetail } from '@/lib/useMentionPersonalityDetail';
import type { ChatInputProps } from './chat-input/types';
import type { ComposerAttachment } from '@seanhogg/builderforce-brain-ui';
import { webAttachmentDownload } from '@/lib/brain/webAttachmentDownload';
// The shell's own sheet — imported here so the composer renders right wherever it is
// dropped, not only beside a Brain panel.
import '@seanhogg/builderforce-brain-ui/styles.css';
export type { ChatModelOptions, ChatModelSelection } from '@seanhogg/builderforce-brain-ui';
export type { ChatInputAttachment, ChatInputProps, ComposerAddMenuItem, ComposerStarters, ComposerSuggestion } from './chat-input/types';

/** One stable empty list, so an omitted `pendingAttachments` never looks like a change. */
const NO_ATTACHMENTS: readonly ComposerAttachment[] = [];
/** What the `+` menu's file picker offers: originals, not pre-trimmed conversions. */
const ATTACH_ACCEPT = 'image/*,.pdf,.txt,.md,.csv,.tsv,.json,.docx,.rtf,.xlsx,.pptx';
const noop = () => {};

/**
 * The web's prompt area: a THIN adapter over the shared `BrainComposer` — the one
 * composer every BuilderForce surface (web Brain, canvas, VS Code, Rovr) mounts, with
 * its `+` menu, `/` Work panel and built-in Status tab. This file only maps the web's
 * long-standing `ChatInputProps` contract and next-intl copy onto it, and adds the
 * web's own facts: the exam gate, starting points, the queued-turns receipt.
 */
export function ChatInput(props: ChatInputProps) {
  const {
    value, onChange, onSubmit, placeholder, ariaLabel, disabled = false, submitLabel,
    running = false, onStop, pause, onQueue, sendSteers, queued, rows = 2, submitOnEnter = true,
    onAttach, onAddContext, webBrowsing, onWebBrowsingChange, accountSettingsHref,
    modeVocabulary, memoryUnavailableReason, showBrainIcon = false, showVoice = false,
    pendingAttachments = NO_ATTACHMENTS, onRemoveAttachment, secondaryContent,
    mentionables, onMention, ticketables, onTicketTag, contextControls, contextUsage, addMenuItems,
    starters, suggestions, account, className, focusToken, modeGate, historyEntries,
  } = props;
  const t = useTranslations('chatInput');
  const mentionDetail = useMentionPersonalityDetail(!!mentionables && mentionables.length > 0);
  const tBrain = useTranslations('brain');
  const router = useRouter();
  // THE exam gate (`lib/academic/assessment.ts`): a closed-book assessment live on the
  // board on stage refuses every turn from every composer — this one included.
  const gate = useAssistantGate();
  const closed = disabled || !gate.assistantAllowed;

  const options = useComposerOptions(props);
  const tCommon = useTranslations('common');
  const copy = useCopyToClipboard();
  const accountPort = useComposerAccount({ enabled: account !== null, projectId: account?.projectId ?? null });
  const { getDiagnostics } = props;
  const { copy: copyReport } = copy;
  const composerOptions = useMemo(() => getDiagnostics === undefined ? options : {
    ...options,
    menuActions: [{
      id: 'copy-chat-diagnostics',
      label: tCommon('copyDiagnostics'),
      disabled: !getDiagnostics,
      onChoose: () => { if (getDiagnostics) void copyReport(getDiagnostics); },
    }],
  }, [options, getDiagnostics, tCommon, copyReport]);
  const bundle = useBrainComposerLabels(modeVocabulary);
  // The host's own words win where it has them: the verb on Send (the canvas names its
  // intent), and why memory is unavailable on this surface. What Send does while a run
  // streams - steer it, or queue the message - is the composer's `sendSteers`: the host says
  // so from its turn door; a host that holds its sends and gives no explicit queue (the
  // canvas) is queueing; a host with neither acts on it now, so its own verb names that button.
  const holdsQueue = queued !== undefined;
  const labels = useMemo<BrainComposerLabels>(() => (submitLabel || memoryUnavailableReason
    ? {
        ...bundle,
        composer: {
          ...bundle.composer,
          ...(submitLabel ? { send: submitLabel, ...(holdsQueue ? {} : { queueSend: submitLabel }) } : {}),
          ...(memoryUnavailableReason ? { memoryUnavailable: memoryUnavailableReason } : {}),
        },
      }
    : bundle), [bundle, submitLabel, memoryUnavailableReason, holdsQueue]);
  const sendVerbSteers = sendSteers ?? (holdsQueue && onQueue === undefined ? false : undefined);

  // Starting points and next steps: the same two affordances on every prompt. The
  // catalogue opens from `+`; the chips stand down while it is open, while a turn
  // runs, and the moment there is text in the box.
  const starterControl = useComposerStarters(starters);
  const guest = account === null && props.signedIn === false;
  const tGuest = useTranslations('guestBrain');
  const menuItems = useMemo<SharedAddMenuItem[] | undefined>(() => {
    const rows = [...(starterControl.menuItem ? [starterControl.menuItem] : []), ...(addMenuItems ?? [])];
    // A fragment, not the bare node: the shared menu's ReactNode comes from a second
    // copy of React's types, and only an element is assignable across the two.
    return rows.map((row) => ({ ...row, icon: <>{row.icon}</> }));
  }, [starterControl.menuItem, addMenuItems]);
  // Held turns, as the shared chips every surface lists (removable before they send).
  const queuedChips = queued && queued.items.length > 0
    ? (
      <QueuedTurnChips
        items={queued.items}
        textOf={(text) => text}
        onRemove={queued.remove}
        labels={{ list: tBrain('queuedList'), hint: tBrain('queuedHint'), remove: tBrain('queuedRemove') }}
      />
    )
    : null;
  const above = props.above || starterControl.catalog || queuedChips ? <>{props.above}{starterControl.catalog}{queuedChips}</> : undefined;
  // The chips stand down while the starting points are open; the composer itself hides
  // them over a non-empty box and while a turn runs.
  const suggestionRow = suggestions?.length && !starterControl.open
    ? { items: suggestions, label: t('suggestionsLabel') }
    : undefined;

  const attachFiles = useCallback((files: File[]) => {
    if (!onAttach) return;
    void (async () => { for (const file of files) await onAttach(file); })();
  }, [onAttach]);
  const attachments = useMemo(() => (onAttach
    ? {
        // The chips as they are: thumbnail, upload state, the original on this device for the preview.
        items: pendingAttachments,
        // An uploaded file needs the app's bearer token to read (`webAttachmentDownload`).
        onDownload: webAttachmentDownload,
        onAdd: attachFiles,
        onRemove: onRemoveAttachment ?? noop,
        accept: ATTACH_ACCEPT,
      }
    : undefined), [onAttach, pendingAttachments, attachFiles, onRemoveAttachment]);
  const browsing = useMemo(
    () => (onWebBrowsingChange ? { on: !!webBrowsing, onChange: onWebBrowsingChange } : undefined),
    [webBrowsing, onWebBrowsingChange],
  );
  const openAccountSettings = useCallback(() => {
    if (accountSettingsHref) router.push(accountSettingsHref);
  }, [router, accountSettingsHref]);

  const context = contextControls || showBrainIcon
    ? (
      <>
        {contextControls}
        {showBrainIcon && (
          <Link href="/brainstorm" className="bf-cmp-iconbtn" title={t('brainstorm')} aria-label={t('brainstorm')}>
            <Icon name="message" size={20} />
          </Link>
        )}
      </>
    )
    : undefined;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (value.trim() && !closed) onSubmit();
  };

  return (
    // A form, so a host's submit (and assistive tech) reach the same one branch as
    // Enter and the Send button.
    <form onSubmit={handleSubmit} className={['bf-web-prompt', className].filter(Boolean).join(' ')}>
      <BrainComposer
        value={value}
        onChange={onChange}
        onSubmit={onSubmit}
        running={running}
        onStop={onStop}
        {...(pause ? { pause } : {})}
        onQueue={onQueue}
        {...(sendVerbSteers !== undefined ? { sendSteers: sendVerbSteers } : {})}
        disabled={closed}
        blockedNotice={<AssessmentGateNotice gate={gate} />}
        placeholder={placeholder}
        ariaLabel={ariaLabel}
        rows={rows}
        submitOnEnter={submitOnEnter}
        focusToken={focusToken}
        options={composerOptions}
        modeGate={modeGate}
        account={accountPort}
        onAccountSettings={accountSettingsHref ? openAccountSettings : undefined}
        attachments={attachments}
        onAddContext={onAddContext}
        webBrowsing={browsing}
        addMenuAccess={guest ? { label: tGuest('signUpFree'), request: () => router.push('/register') } : undefined}
        addMenuItems={menuItems}
        mentions={mentionables && mentionables.length > 0 && onMention ? { participants: mentionables, onPick: onMention, detail: mentionDetail } : undefined}
        tickets={ticketables && ticketables.length > 0 && onTicketTag ? { tickets: ticketables, onPick: onTicketTag } : undefined}
        voice={showVoice}
        context={context}
        contextUsage={contextUsage}
        historyEntries={historyEntries}
        above={above}
        suggestions={suggestionRow}
        below={secondaryContent
          ? <div style={{ display: 'flex', justifyContent: 'flex-end', minWidth: 0, flexWrap: 'wrap' }}>{secondaryContent}</div>
          : undefined}
        labels={labels}
      />
      {copy.state !== 'idle' && <span role="status">{tCommon(copy.state === 'copied' ? 'copied' : 'copyFailed')}</span>}
    </form>
  );
}
