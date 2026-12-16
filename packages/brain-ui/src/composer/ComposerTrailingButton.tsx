/**
 * The composer's ONE trailing button — mic, Send or Stop — and, while a run is live and the host can hold it, Pause / Resume
 * beside it (the run store's `useRunPause`, the same control every host passes). Which one is the shared
 * `promptTrailingAction` rule; the dictation is the shared `useVoiceDictation`, and
 * where the runtime cannot listen there is no mic at all. Send during a run queues the
 * message behind it, so its name says so — unless the host STEERS the run with Send
 * (`onQueue`), and then "Queue for after" sits beside it, naming its shortcut.
 */
import { promptTrailingAction } from '../promptTrailingAction';
import { useVoiceDictation } from '../useVoiceDictation';
import { Icon } from '@builderforce/design-system/react';
import type { ComposerLabels } from './labels';
import type { RunPauseControl } from '@seanhogg/builderforce-brain-embedded';

/** The platform's spelling of the queue shortcut: `⌥+Enter` on macOS, `Alt+Enter` elsewhere. */
export function queueShortcutKeys(nav: { platform?: string; userAgentData?: { platform?: string } } | undefined = typeof navigator === 'undefined' ? undefined : (navigator as never)): string {
  const platform = nav?.userAgentData?.platform || nav?.platform || '';
  return /mac|iphone|ipad/i.test(platform) ? '⌥+Enter' : 'Alt+Enter';
}

export interface ComposerTrailingButtonProps {
  labels: ComposerLabels;
  canSubmit: boolean;
  running: boolean;
  disabled?: boolean;
  onSend: () => void;
  onStop?: () => void;
  /** The live run's Pause / Resume (`useRunPause`): shown beside Stop / Send while it runs. Absent ⇒ no Pause. */
  pause?: RunPauseControl;
  /** Mid-run "Queue for after" — shown beside Send while a run is going and there is text. */
  onQueue?: () => void;
  /** Whether Send while a run streams steers the run (true/absent: the host's `queueSend` verb) or holds the message (false: `queueHold`). */
  sendSteers?: boolean;
  /** Offer dictation. Needs the current text reader + setter. */
  voice?: { getValue: () => string; setValue: (value: string) => void };
}

const noopGet = () => '';
const noopSet = () => undefined;

/** Pause / Resume of the live run: pressed (`aria-pressed`) while the run is held, and then it reads Resume. */
function ComposerPauseButton({ labels, pause }: { labels: Pick<ComposerLabels, 'pause' | 'resume'>; pause: RunPauseControl }) {
  const label = pause.paused ? labels.resume : labels.pause;
  return (
    <button type="button" className={`bf-cmp-iconbtn bf-cmp-iconbtn--pause${pause.paused ? ' is-active' : ''}`} onClick={() => pause.toggle()} title={label} aria-label={label} aria-pressed={pause.paused}>
      <Icon name={pause.paused ? 'play' : 'pause'} size={14} />
    </button>
  );
}

export function ComposerTrailingButton({ pause, ...props }: ComposerTrailingButtonProps) {
  // One tree shape whether or not Pause shows, so the trailing action (and a dictation in progress) is never remounted.
  return (
    <>
      {pause && props.running ? <ComposerPauseButton labels={props.labels} pause={pause} /> : null}
      <TrailingAction {...props} />
    </>
  );
}

function TrailingAction({ labels, canSubmit, running, disabled = false, onSend, onStop, onQueue, sendSteers, voice }: Omit<ComposerTrailingButtonProps, 'pause'>) {
  const dictation = useVoiceDictation(voice?.getValue ?? noopGet, voice?.setValue ?? noopSet);
  const action = promptTrailingAction({
    canSubmit,
    running,
    canStop: !!onStop,
    voice: !!voice && dictation.supported,
    recording: dictation.recording,
  });
  if (action === 'voice') {
    const label = dictation.recording ? labels.stopDictation : labels.dictate;
    return (
      <button
        type="button"
        className={`bf-cmp-iconbtn bf-cmp-iconbtn--voice${dictation.recording ? ' is-listening' : ''}`}
        title={label}
        aria-label={label}
        aria-pressed={dictation.recording}
        disabled={disabled}
        onClick={dictation.recording ? dictation.stopVoice : dictation.startVoice}
      >
        <Icon name="mic-filled" size={16} />
      </button>
    );
  }
  if (action === 'stop') {
    return (
      <button type="button" className="bf-cmp-iconbtn bf-cmp-iconbtn--stop" onClick={() => onStop?.()} title={labels.stop} aria-label={labels.stop}>
        <Icon name="stop" size={12} />
      </button>
    );
  }
  const label = running ? (sendSteers === false ? labels.queueHold : labels.queueSend) : labels.send;
  const send = (
    <button type="submit" className="bf-cmp-iconbtn bf-cmp-iconbtn--send" onClick={(e) => { e.preventDefault(); onSend(); }} disabled={!canSubmit || disabled} title={label} aria-label={label}>
      <Icon name="arrow-up" size={16} />
    </button>
  );
  if (!(running && onQueue && canSubmit)) return send;
  const queueLabel = labels.queueAfter(queueShortcutKeys());
  return (
    <>
      <button type="button" className="bf-cmp-queuebtn" onClick={onQueue} disabled={disabled} title={queueLabel} aria-label={queueLabel}>
        <Icon name="queue" size={16} />
        <span className="bf-cmp-queuebtn__text">{labels.queueAfterShort}</span>
      </button>
      {send}
    </>
  );
}
