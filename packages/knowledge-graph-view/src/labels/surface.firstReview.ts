/** The words of the first-run welcome card (design prototype `#first`): what a review is, the three questions it answers, and the one button that starts it. English defaults, typed by their own shape. */

export const FIRST_REVIEW_WORDS = {
    label: 'Review this project',
    title: 'Review this project to see it',
    body: 'A review reads the code on this machine, maps how the parts connect and checks it against the fundamentals. Nothing is uploaded unless you choose to sync.',
    /** The project line: its name and the files the plan counted (`{files}` a counted phrase). */
    projectFiles: '{files}',
    projectFilesNone: 'counted when the review starts',
    willTitle: 'It answers three questions',
    willWhere: 'How big it is, how the parts connect and where it runs, as a map you can walk into.',
    willWrong: 'Dead code, copies, loops and oversized classes, biggest win first, each shown before and after.',
    willUntested: 'Which files carry no test, so you know where a change is least safe.',
    history: 'Also read the last 90 days of git history, to show what changes most',
    keepLabel: 'Afterwards, keep it current',
    keepCommit: 'after every commit',
    keepNight: 'every night',
    keepAsk: 'only when I ask',
    go: 'Review this project',
    openLast: 'Open the last review',
    close: 'Close and open the last review',
    /** While the first review runs. `{name}`. */
    reviewing: 'Reviewing {name}',
    reviewingNote: 'Everything is read on this machine. The answers open as soon as the review finishes; you can stop it at any time.',
    progress: 'Review progress',
    stop: 'Stop',
} as const;

export type FirstReviewWords = { [K in keyof typeof FIRST_REVIEW_WORDS]: string };
