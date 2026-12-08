/**
 * Every user-facing sentence a Creation Canvas turn can produce that the MODEL did not
 * write.
 *
 * ── WHY THESE ARE INJECTED RATHER THAN WRITTEN INLINE ────────────────────────────
 * A canvas turn hands its result straight to the session transcript, so a runtime notice
 * — "I couldn't prepare any canvas changes from that request", "nothing was created",
 * the page-count warning — is read by the user as Brain speaking. They were hardcoded
 * English inside the turn runner, which meant a French or Chinese visitor on the public
 * landing canvas got an English system line in the middle of their own conversation, on
 * the surface most likely to be their first contact with the product.
 *
 * The runner is not a React component and must not be, so it cannot call
 * `useTranslations` itself. It takes this object instead: the surface builds it from the
 * catalogs and passes it in. The English text therefore lives in `en.json` with its four
 * translations and NOWHERE else — no module-level default to drift from them.
 *
 * `GuestAiUnavailableError` already proved the shape one case over: it is thrown as a
 * TYPE precisely so the surface can say it in the visitor's language.
 */

/** The narrow slice of a next-intl translator these notices need — the canvas
 *  translator seam under this module's historical name. Declared once in
 *  `domains/canvas/domain/canvasText.ts`, because this file and `application/ImportCanvasFile.ts`
 *  had independently invented the identical type. */
export type { CanvasTextTranslator as CanvasNoticeTranslator } from '@/domains/canvas/domain/canvasText';
import type { CanvasTextTranslator as CanvasNoticeTranslator } from '@/domains/canvas/domain/canvasText';

export interface CanvasNotices {
  /** A canvas change was proposed but the model said nothing about it. */
  addedToCanvas: string;
  /** The turn produced neither an answer nor a change. */
  noAnswer: string;
  /** The turn changed the canvas and was still working when its step budget ran out.
   *  Distinct from `addedToCanvas`: the work is real but not finished, and the user
   *  is told how to resume it rather than left to guess whether it is complete.
   *  Names the files the turn changed: this sentence is what the transcript keeps of the
   *  turn, so it is all the NEXT turn ("continue") knows of what was already done. */
  stepsExhausted(changedFiles: readonly string[]): string;
  /** The turn was working inside an app and its step budget ran out before it changed
   *  anything. Distinct from `noAnswer`: the request was fine, and "continue" resumes it. */
  stepsExhaustedUnchanged: string;
  /** The turn provisioned an app workspace and then stopped without writing a line of the
   *  app, after every recovery was spent. Distinct from `addedToCanvas`: the board holds a
   *  template, not what was asked for, and the preview proves it. */
  buildNotAuthored: string;
  /** A response hit the output limit and the turn is asking again in smaller steps — a
   *  RECOVERY the run narrates, not a failure. `attempt` of `max` re-statements. */
  responseTruncatedRetry(attempt: number, max: number): string;
  /** The model's tool call could not be parsed and the turn is asking again — a recovery too. */
  toolCallUnreadableRetry(attempt: number, max: number): string;
  /** The model provider failed under the request — went silent, or broke mid-answer
   *  (overloaded, errored) — and no other model could take over, so the turn was
   *  abandoned. Distinct from `noAnswer`: nothing is wrong with what was asked, and
   *  retrying is the right next move. */
  providerFailed: string;
  /** The turn CHANGED the board and was then abandoned mid-work — the provider went
   *  silent, or the model looped — with no model left to finish it. Distinct from
   *  `addedToCanvas`, which this used to fall through to: a build that wrote only
   *  `index.html` was reported as delivered above a "Hello World!" preview. */
  stoppedPartway: string;
  /** A tool failed, and its error is the most useful thing the turn can report. */
  toolError(detail: string): string;
  /** The model answered, but never executed the change the request asked for. Its answer
   *  is the deliverable and is kept; this is appended so the board is not misrepresented. */
  answeredWithoutCanvasChange(answer: string): string;
  /** The answer CLAIMED an artifact that does not exist, so it is replaced. */
  unverifiedCreation(hasTabularData: boolean): string;
  /** The answer quoted placeholder figures on a canvas that holds real rows. */
  fabricatedData(answer: string): string;
  /** A page count was requested and no authored document verifies it. */
  documentUnverified(requestedPages: number): string;
  /** A document was authored, and it is measurably shorter than the request. */
  documentIncomplete(authoredWords: number, estimatedPages: number, requestedPages: number): string;
}

/**
 * Bind the `creationCanvas.notice` catalog into the shape the turn runner consumes.
 *
 * Cheap and pure, so a caller may build it per render; the surface memoizes it anyway to
 * keep the turn options stable.
 */
export function canvasNoticesFrom(t: CanvasNoticeTranslator): CanvasNotices {
  return {
    addedToCanvas: t('addedToCanvas'),
    noAnswer: t('noAnswer'),
    stepsExhausted: (changedFiles) => (changedFiles.length
      ? `${t('stepsExhausted')} ${t('stepsExhaustedFiles', { files: changedFiles.join(', ') })}`
      : t('stepsExhausted')),
    stepsExhaustedUnchanged: t('stepsExhaustedUnchanged'),
    buildNotAuthored: t('buildNotAuthored'),
    responseTruncatedRetry: (attempt, max) => t('responseTruncatedRetry', { attempt, max }),
    toolCallUnreadableRetry: (attempt, max) => t('toolCallUnreadableRetry', { attempt, max }),
    providerFailed: t('providerFailed'),
    stoppedPartway: t('stoppedPartway'),
    toolError: (detail) => t('toolError', { detail }),
    answeredWithoutCanvasChange: (answer) => `${answer}\n\n${t('answeredWithoutChange')}`,
    unverifiedCreation: (hasTabularData) => t(hasTabularData ? 'unverifiedCreationTabular' : 'unverifiedCreationPlain'),
    fabricatedData: (answer) => `${answer}\n\n${t('fabricatedData')}`,
    documentUnverified: (requestedPages) => t('documentUnverified', { requestedPages }),
    documentIncomplete: (authoredWords, estimatedPages, requestedPages) =>
      t('documentIncomplete', { authoredWords, estimatedPages, requestedPages }),
  };
}
