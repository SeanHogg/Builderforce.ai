/**
 * THE commit-message classifier (Conventional Commits 1.0; SZZ's fix rule): the dossier reads it, and run-delta's `szz.ts`
 * imports it. Pure and import-free.
 */

/** The fix registry's message rule: a conventional `fix:`/`fix(…)`, or a fix/bug/hotfix/regression word. */
export const FIX_MESSAGE_PATTERNS: readonly RegExp[] = [
    /^(fix|hotfix|bugfix)(\(.+\))?!?:/i,
    /\b(fix(e[sd])?|bug(fix)?|hotfix|regression|broke(n)?|crash(es|ed)?)\b/i,
];

export const isFixMessage = (message: string): boolean => {
    const subject = message.split('\n')[0] ?? '';
    return FIX_MESSAGE_PATTERNS.some((p) => p.test(subject));
};

export const COMMIT_TYPES = ['feat', 'fix', 'refactor', 'perf', 'docs', 'test', 'chore', 'build', 'ci', 'style', 'revert'] as const;
export type CommitType = (typeof COMMIT_TYPES)[number];

export interface CommitIntent { type?: CommitType; scope?: string; breaking: boolean; tickets: string[]; isFix: boolean }

const CONVENTIONAL = /^([a-z]+)(?:\(([^)]*)\))?(!)?:/i;
const TICKET = /#\d+\b|\b[A-Z][A-Z0-9]+-\d+\b/g;

export function parseCommitSubject(subject: string): CommitIntent {
    const match = CONVENTIONAL.exec(subject);
    const type = COMMIT_TYPES.find((t) => t === match?.[1]?.toLowerCase());
    return {
        ...(type ? { type } : {}),
        ...(type && match?.[2] ? { scope: match[2] } : {}),
        breaking: !!type && !!match?.[3],
        tickets: [...new Set(subject.match(TICKET) ?? [])],
        isFix: type === 'fix' || isFixMessage(subject),
    };
}
