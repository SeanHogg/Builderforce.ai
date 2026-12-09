/**
 * The host's answer to a composer `/` command (PRD 31 §W11), drawn as a HOST message — in the
 * transcript (`ComposerCommandRows.tsx`, where it is kept with the chat) or, when it could not be
 * recorded there, in a notices slot with a dismiss. Never a model turn. A `/help` answer (or an unknown command, or a
 * typo's syntax) is the SAME list the `/` menu's Actions tab draws (`ActionsPane`);
 * an outcome is its lines, the launcher's link as selectable text, and its follow-up commands.
 *
 * The link carries the launcher's per-launch token in its fragment, so it is shown for the
 * person to copy and reopened through the host (`/launch` or `/launch external`), never logged.
 */
import { isComposerReply, type ComposerReply } from '@seanhogg/builderforce-brain-embedded';
import { ActionsPane, type PromptOptionsCommands } from '../promptOptions/ActionsPane';
import { promptOptionsLabels } from '../promptOptions/types';
import type { PromptOptionsLabels } from '../promptOptions/types';
import { composerCommandRowLabels, type ComposerCommandRowLabels } from './labels';

export interface ComposerCommandReplyProps {
  reply: ComposerReply;
  labels?: Partial<ComposerCommandRowLabels>;
  /** The `/` menu's labels: a `/help` answer draws the Actions list with them. */
  menuLabels?: Partial<PromptOptionsLabels>;
  /** The Actions tab's handlers — choosing an entry in a `/help` answer does what it does there. */
  commands: PromptOptionsCommands | undefined;
  /** Run a follow-up command line (`/launch`, `/launch external`). */
  onRun: (line: string) => void;
  /** Only a reply shown outside the transcript can be dismissed; one kept in the chat stays. */
  onDismiss?: () => void;
}

export function ComposerCommandReply({ reply: given, labels, menuLabels, commands, onRun, onDismiss }: ComposerCommandReplyProps) {
  const text = composerCommandRowLabels(labels);
  // Never throw on a reply that is not the shape it claims (a stored one crossed a trust boundary): draw nothing rather than crash the transcript.
  const reply: ComposerReply = isComposerReply(given) ? given : { kind: 'text', tone: 'info', lines: [] };
  const tone = reply.kind === 'text' ? reply.tone : 'info';
  return (
    <div className={`bf-command-reply bf-command-reply--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <div className="bf-command-reply__body">
        {(reply.lines ?? []).map((line, index) => <p key={index} className="bf-command-reply__line">{line}</p>)}
        {reply.kind === 'help' && (
          <div className="bf-command-reply__list">
            <ActionsPane
              commands={{ help: reply.help, onChoose: (id) => { onDismiss?.(); commands?.onChoose(id); } }}
              labels={promptOptionsLabels(menuLabels)}
            />
          </div>
        )}
        {reply.kind === 'text' && reply.link && <code className="bf-command-reply__link">{reply.link}</code>}
        {reply.kind === 'text' && reply.actions && reply.actions.length > 0 && (
          <div className="bf-command-reply__actions">
            {reply.actions.map((action) => (
              // A label is free text from the transcript: the exact command the button runs is always shown beside it.
              <button key={action.command} type="button" className="bf-btn bf-command-reply__action" title={action.command} onClick={() => onRun(action.command)}>
                <span className="bf-command-reply__action-label">{action.label}</span>
                <code className="bf-command-reply__action-command">{action.command}</code>
              </button>
            ))}
          </div>
        )}
      </div>
      {onDismiss && (
        <button type="button" className="bf-btn bf-command-reply__dismiss" aria-label={text.dismiss} title={text.dismiss} onClick={onDismiss}>
          ×
        </button>
      )}
    </div>
  );
}
