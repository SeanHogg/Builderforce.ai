/** The words of the Review tab's cards (last review, changed since then, keep it current, past reviews, what a review reads): English defaults, typed by their own shape. */

export const REVIEW_CARD_WORDS = {
    /** Last review. `{when}`, `{what}`, `{files}` (a counted phrase), `{duration}`. */
    lastTitle: 'Last review',
    lastTitleWhen: 'Last review · {when}',
    lastNever: 'This folder has not been reviewed on this machine yet.',
    lastBody: '{what} · {files} · took {duration}. Every answer comes from this review.',
    lastBodyNoTime: '{what} · {files}. Every answer comes from this review.',
    whatFirst: 'First review',
    whatFull: 'Full review',
    whatUpdate: 'Update',
    whatServer: 'Server copy',
    /** Changed since then. `{count}` more files than the list shows. */
    changedTitle: 'Changed since then',
    changedNone: 'Nothing. The answers are current.',
    changedBody: 'An update reads only these and redraws what they touch.',
    changedMore: '+{count} more',
    /** Keep it current. */
    keepTitle: 'Keep it current',
    keepLabel: 'When to review',
    keepCommit: 'After every commit',
    keepCommitBody: 'Only the files a commit touched are read again. Takes seconds.',
    keepNight: 'Every night',
    keepNightBody: 'A full review at 02:00, ready in the morning. Runs only while the editor is open.',
    keepAsk: 'Only when I ask',
    keepAskBody: 'Nothing runs until you press the button.',
    keepSaved: 'Saved',
    keepFailed: 'Could not save this choice.',
    keepReadFailed: 'Could not read the current choice; showing the default.',
    keepNoRepository: "No git repository found — 'After every commit' can't run here.",
    keepLoading: 'Reading the choice…',
    /** Why a saved choice is not running (the status line under the choices). */
    keepBlockedUntrusted: 'Trust this workspace to let reviews run on their own.',
    keepBlockedRootNotOpen: "This folder is not open here, so it can't be reviewed on its own.",
    keepBlockedNotRunning: "Scheduled reviews aren't running in this window — reload the window.",
    /** When the next one runs. `{time}` is the local time of the night's review. */
    keepNextCommit: 'Next review: after your next commit',
    keepNextNight: 'Next review: tonight at {time}',
    /** The last automatic review. `{when}` a local date and time; `{outcome}` is one of the phrases below. */
    keepLast: 'Last automatic review: {when} — {outcome}',
    keepOutcomeStarted: 'it started',
    keepOutcomeDone: 'it finished',
    keepOutcomeStopped: 'it was stopped',
    keepOutcomeFailed: 'it failed',
    keepOutcomeNoFiles: 'no reviewable file changed',
    keepOutcomeUnchanged: 'nothing changed since the last one',
    keepOutcomeLate: 'the editor was asleep at 02:00',
    keepOutcomeReviewing: 'a review was already running',
    /** Past reviews. `{score}`, `{missing}`. */
    pastTitle: 'Past reviews',
    pastScore: 'maintainability {score} · {missing} missing',
    pastNoScore: 'no score kept',
    pastWhat: '{what} · {files} · took {duration}',
    pastWhatNoTime: '{what} · {files}',
    pastNone: 'No earlier reviews of this folder.',
    pastOpen: 'Open the review of {when}',
    /** What a review reads. */
    readsTitle: 'What a review reads',
    readsCode: 'Code and calls',
    readsCodeValue: 'every file',
    readsHistory: 'Commit history',
    readsHistoryOn: 'last 90 days',
    readsHistoryOff: 'not read',
    readsCollected: 'collected',
    readsEstimated: 'estimated',
    readsAbsent: 'not set up',
} as const;

export type ReviewCardWords = { [K in keyof typeof REVIEW_CARD_WORDS]: string };
