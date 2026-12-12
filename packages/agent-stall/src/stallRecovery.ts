/**
 * The stall GATE and its recovery wording: the re-prompt budget, the shape classifier, the
 * nudges and the user-facing notices. Split from `index.ts`; every name is still exported
 * from the package entry. PURE — no I/O, no clock.
 */

import { announcesUntakenAction, claimsMissingToolData } from './stallDetectors.js';
import { delegatesExecutableWork, handoffRecoveryNudge, type HandoffContext } from './handoff.js';
import {
  asksPermissionForRequestedWork,
  askUserAdvertised,
  permissionRecoveryNudge,
  type PermissionMenuContext,
} from './permissionMenu.js';

/**
 * How many times ONE run may re-prompt a model that announced a tool call and then
 * ended the turn without making one. Each costs a model turn, so it stays small —
 * but >1, because the stall repeats: the models that promise "I'll search…" tend to
 * promise it twice. Callers keep their own iteration ceiling as the outer bound.
 */
export const MAX_ANNOUNCEMENT_RECOVERIES = 3;

/**
 * The re-prompt. One wording for every surface, so a stalling model gets the same
 * correction in a Brain chat as in an autonomous cloud run.
 *
 * @param lastChance the caller has exhausted {@link MAX_ANNOUNCEMENT_RECOVERIES} —
 * escalate, because after this turn the reply is shown to the user as-is.
 */
export function stallRecoveryNudge(
  lastChance: boolean,
  shape?: StallShape | null,
  ctx?: PermissionMenuContext,
): string {
  // The HANDOFF shape gets its own correction — see `handoffRecoveryNudge` for why the
  // wording below is actively counterproductive against it.
  if (shape === 'handed-off') return handoffRecoveryNudge(lastChance);
  // …and so does the PERMISSION MENU, for the same reason and one more: which correction
  // is right depends on whether this surface HAS `ask_user`. Told to ask through a tool
  // it was never advertised, a model narrates the call instead of making it — turning a
  // polite stall into shape #2. `ctx` is optional so a caller that has not adopted it
  // gets the no-tool branch, which is correct wherever the tool is genuinely absent.
  if (shape === 'asked-permission') {
    return permissionRecoveryNudge(lastChance, askUserAdvertised(ctx?.availableToolNames));
  }
  return (
    // Covers BOTH stall shapes: the promise ("I'll check…") and the missing-data claim
    // ("the required tools have not returned results"). The second wording matters —
    // a model told only "you said you would call a tool" when it never said any such
    // thing tends to repeat the same excuse rather than act.
    'Your last turn made zero tool calls. You either said you would call a tool and did not, reported'
    + ' that tool results were missing — no results exist because you never made the call — or returned'
    + ' nothing at all.'
    + ' Make the call NOW in this turn, then answer using its result. If no tool can give you that data,'
    + ' say plainly which data you are missing and answer with what you already have.'
    + ' Do not announce another call, and do not reply with an empty message.'
    + (lastChance
      ? ' This is your last chance to act: you have now stated an intention without acting several times in'
        + ' a row. Either emit a tool call in this turn, or give your complete final answer from what you'
        + ' already know — an answer that only describes what you are about to do will be shown to the user as-is.'
      : '')
  );
}

/** The facts a loop knows about the turn it just finished. */
export interface StalledTurnInput extends HandoffContext, PermissionMenuContext {
  /** Text the assistant produced this turn. */
  text: string;
  /** Tool calls the assistant made this turn. Non-empty means it acted — never a stall. */
  toolCallCount: number;
  /** How many tools the turn was offered. Zero means it had nothing to call. */
  availableToolCount: number;
  /** Recoveries already spent in this run. */
  recoveriesUsed: number;
  // `availableToolNames` + `requestText` come from HandoffContext. BOTH are optional and
  // BOTH are required for the HANDOFF shape below to fire, so a loop that has not
  // adopted them keeps exactly the four shapes it shipped with.
}

/**
 * The FOURTH shape, and the emptiest: the model produced no tool call AND no words.
 *
 * It reads like a transient blip and is treated as one — every loop here breaks out and
 * either shows "No response." or asks the same model for one more, tool-free, synthesis.
 * But a turn offered tools, asked a question, and answering with silence is not a
 * finished answer under any reading; it is the same "would not act" failure with the
 * narration stripped off, and the same remedy (re-prompt, then a different model) works
 * on it. Measured on the manager's accountability chat, 2026-07-31: the connected account
 * errored, the run landed on another model, that model returned an empty turn, the
 * tool-free synthesis re-asked THE SAME model and got another one — and the operator got
 * a 400 reading "produced no reply … this usually clears on a retry" for the fourth time
 * in four days. Nothing had retried anything.
 *
 * Requires `availableToolCount > 0` like the others: a turn with nothing to call is a
 * plain completion, and an empty one there is the caller's problem, not a stall.
 */
export function isEmptyTurn(input: StalledTurnInput): boolean {
  return input.toolCallCount === 0 && input.availableToolCount > 0 && input.text.trim() === '';
}

/**
 * WHICH stall this is. The remedy is the same for all five — re-prompt, then swap
 * models — but the WORDS are not, and using one wording for five shapes is how a model
 * that wrote a perfectly clear set of instructions got told it had "said you would call
 * a tool and did not", disputed the premise, and repeated itself. Callers pass this to
 * {@link stallRecoveryNudge} and the notices so the correction fits what happened.
 *
 * Ordered by specificity: `handed-off` is checked before `announced` because a closing
 * "Then run the build" satisfies both readings and only one of them is useful. The same
 * reasoning puts `asked-permission` above `announced`: "I can rebase these if you'd like"
 * carries a first-person verb that `announcesUntakenAction` will match, and correcting it
 * as a broken promise ("you said you would call a tool and did not") describes a turn that
 * did not happen — it promised nothing, it asked.
 *
 * `asked-permission` also outranks `handed-off`, which is the one ordering here that is a
 * JUDGEMENT rather than a containment. A reply can satisfy both: the measured chat-#115
 * turn closed on an offer menu, and one line of its Recommendations ("Someone needs to
 * push these branches and open PRs") reads as a handoff — on the strength of a SCRIPT_NOUN
 * alone, with no command quoted and no runner named anywhere in the reply. Two things
 * decide it. The offer is the SIGN-OFF, so it is what actually ended the run; and the
 * permission correction is the more general of the two — "the answer is yes, do it, and
 * use `ask_user` if something really is my call" also covers running the commands, whereas
 * "run the commands you listed" says nothing about the offer left hanging under it. A
 * reply that hands off commands and offers nothing still lands on `handed-off`, because
 * the permission gate needs an offer to fire at all.
 */
export type StallShape = 'empty' | 'handed-off' | 'asked-permission' | 'announced' | 'missing-data';

/**
 * Is this turn a stall at all — tools were offered, none were called, and the model
 * either only promised, blamed the absence of results it never asked for, handed the
 * remaining work to the user, or said nothing whatsoever? The budget-independent half,
 * so the gates below cannot drift on WHAT a stall is while disagreeing only on what to
 * do about it. Returns the SHAPE (or null), because every caller that needs the boolean
 * also needs the wording that goes with it.
 */
export function stallShape(input: StalledTurnInput): StallShape | null {
  if (input.toolCallCount !== 0 || input.availableToolCount <= 0) return null;
  if (isEmptyTurn(input)) return 'empty';
  if (asksPermissionForRequestedWork(input.text, input)) return 'asked-permission';
  if (delegatesExecutableWork(input.text, input)) return 'handed-off';
  if (announcesUntakenAction(input.text)) return 'announced';
  if (claimsMissingToolData(input.text)) return 'missing-data';
  return null;
}

function isStalledTurn(input: StalledTurnInput): boolean {
  return stallShape(input) !== null;
}

/**
 * Should this turn be re-prompted instead of accepted as the final answer?
 *
 * Folds the whole gate — tools were actually offered, the budget is not spent, the
 * turn made no tool calls, and its text is an announcement — so no caller
 * re-implements the branching condition.
 */
export function shouldRecoverStalledTurn(input: StalledTurnInput): boolean {
  return isStalledTurn(input) && input.recoveriesUsed < MAX_ANNOUNCEMENT_RECOVERIES;
}

/**
 * The stall SURVIVED every recovery: same signals, no attempts left.
 *
 * This is the branch that decides whether a run dies loudly or quietly. Without it the
 * loop persists the final promise as the assistant's answer and returns normally, so
 * the user is shown `call builtin_chats_list_tickets with chatId is 85` as a reply and
 * has no idea the model never acted — the reported "it doesn't execute, it just dies".
 * Callers should still show the text (it is what the model said) and additionally
 * surface {@link stallExhaustedNotice}.
 */
export function isExhaustedStall(input: StalledTurnInput): boolean {
  return isStalledTurn(input) && input.recoveriesUsed >= MAX_ANNOUNCEMENT_RECOVERIES;
}

/**
 * How the notices below name the shape. `boolean` is the original signature — `true`
 * meant "empty turn" — and is still accepted so a caller that has not been taught the
 * shapes keeps working.
 */
export type StallShapeArg = boolean | StallShape | null | undefined;

function resolveShape(arg: StallShapeArg): StallShape {
  if (arg === true) return 'empty';
  if (typeof arg === 'string') return arg;
  return 'announced';
}

/**
 * WHAT the spent model actually did, in the notices' words.
 *
 * Split out because the notices below assert it and there are now several answers.
 * Telling an operator a model "described tool calls instead of making them" when it in
 * fact returned a blank turn — or wrote them a correct, complete list of commands to run
 * themselves — sends them looking for narration that is not in the transcript, the same
 * class of misdirection as a report naming the wrong cause. One phrase, every notice.
 */
function whatItDid(shape: StallShape): string {
  const rounds = `${MAX_ANNOUNCEMENT_RECOVERIES} turns in a row`;
  switch (shape) {
    case 'empty':
      return `returned an empty turn — no tool call and no words — ${rounds}`;
    case 'handed-off':
      return `handed the remaining work back to you as commands to run yourself, ${rounds}, rather than running them with the tools it holds`;
    case 'asked-permission':
      return `asked your permission to carry out work you had already asked for, ${rounds}, rather than carrying it out`;
    case 'missing-data':
      return `reported that tool results were missing without ever calling a tool, ${rounds}`;
    default:
      return `described tool calls instead of making them, ${rounds}`;
  }
}

/** The consequence clause — what the reply above IS, given what the model did. */
function whatYouGot(shape: StallShape): string {
  switch (shape) {
    case 'empty':
      return 'there is no answer above to show you.';
    case 'handed-off':
      return 'the steps above are still yours to run — treat the change as UNVERIFIED.';
    case 'asked-permission':
      return 'the work you asked for has NOT been started — the answer above is an offer to start it.';
    default:
      return 'the answer above is only a description of intended actions.';
  }
}

/**
 * The run switched models because the previous one would not emit tool calls. Shown
 * on the timeline, so the swap is visible rather than a silent change of who is
 * answering — a chat that quietly changes model is its own support ticket.
 *
 * @param shape what the spent model actually did — see {@link StallShape}. Legacy
 * callers pass `true` for "returned nothing at all".
 */
export function modelFailoverNotice(from: string | null | undefined, to: string, shape: StallShapeArg = false): string {
  const who = from && from !== 'default' ? `\`${from}\`` : 'The previous model';
  return `${who} ${whatItDid(resolveShape(shape))}, so it cannot complete this request. Retrying on \`${to}\`.`;
}

/**
 * The user-facing explanation for a run that never emitted a tool call and could not
 * be rescued by switching models either.
 *
 * Names every model tried, because "it didn't work" is unactionable while "these two
 * both refused to act" tells the reader whether to pick a third or to suspect their
 * tool catalog.
 *
 * What it must NOT do is name a cause it has not established. This notice used to end
 * "This is a model limitation, not a configuration error — pick a different model", and
 * that sentence was wrong in the one case it most needed to be right: a self-hosted
 * runtime rejecting every request (a prompt over its KV budget, say) yields the same
 * empty turns as a model that will not call tools, and the reader was told to go change
 * a setting that was never the problem while the actual reason sat in their server log.
 * From here the two are genuinely indistinguishable, so the notice now says so and points
 * at the evidence that separates them.
 *
 * @param model the model that actually answered last, when the loop resolved one.
 * @param tried every model attempted this run, when the loop failed over.
 * @param shape what the run ended on — see {@link StallShape}. Legacy callers pass
 * `true` for "blank turns rather than narration".
 */
export function stallExhaustedNotice(model?: string | null, tried?: readonly string[], shape: StallShapeArg = false): string {
  const who = model && model !== 'default' ? `The model \`${model}\`` : 'The model';
  const kind = resolveShape(shape);
  const others = (tried ?? []).filter((m) => m && m !== model);
  return (
    `${who} ${whatItDid(kind)}, so nothing was actually run and `
    + whatYouGot(kind)
    + (others.length
      ? ` This run already failed over from ${others.map((m) => `\`${m}\``).join(', ')}, so the problem`
        + ' is unlikely to be any single model — check that the tool catalog loaded (see the'
        + ' "Tools available to the model" line in a copied diagnostics report).'
      // A HANDED-OFF run proves the opposite of an upstream rejection: the model was
      // reached, understood the task, and wrote out the right commands — it simply
      // would not run them. Sending that reader to their gateway log wastes their time
      // on a request that plainly succeeded.
      : kind === 'handed-off'
        ? ' Nothing upstream failed here — the model reached the right answer and declined to'
          + ' carry it out, which is an agency limitation. Run the steps it listed, or retry on a'
          + ' model from the coding pool, which is selected for exactly this.'
        : ' Before switching models, check your runtime or gateway log for this turn: a request'
          + ' REJECTED upstream — a prompt over the context limit, an exhausted quota — produces'
          + ' exactly these symptoms, and no other model will fix it. If the log is clean, this is'
          + ' a model limitation and a different model is the answer.')
  );
}

/**
 * `tool_choice` for ONE recovery turn after a stall that narrated / omitted a tool
 * call while tools were advertised.
 *
 * Returns `'required'` so the gateway (and Responses `toResponsesToolChoice`) forces
 * a structured call instead of another prose promise. Returns `undefined` when the
 * turn had nothing to call — leave `tool_choice` alone so ordinary chat is untouched.
 */
export function stallRecoveryToolChoice(input: Pick<StalledTurnInput, 'availableToolCount'>): 'required' | undefined {
  return input.availableToolCount > 0 ? 'required' : undefined;
}
