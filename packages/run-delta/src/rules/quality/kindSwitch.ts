/**
 * rules/quality/kindSwitch.ts — `kind-switch` (ilities.maintainability, warn; engineering standard
 * `registry-as-data`): a `switch` on a discriminant member (`x.kind`, `type`, …; `registries.kindSwitch.members`)
 * with at least `minBranches` string-literal cases, or an if / else-if chain of at least `minBranches` `===` / `==`
 * comparisons of the SAME such member against string literals. Pluggable variants belong in ONE registry, one
 * entry and one file each; a branch per kind is the registry written by hand. In changed non-test JS/TS.
 *
 * Ratcheted by `stateSides`: a switch already on the before side persists; only one the run introduced is reported.
 * The anchor hashes the header (`switch (node.kind)` / `if (node.kind === 'a')`), so editing a case body keeps it.
 *
 * Heuristic: text-level over masked source (`support/statements.ts`, `brackets.ts` bracket pairs); WS4 AST facts replace it.
 */

import type { DeltaRule, RuleInput } from '../../contract.js';
import { closeOf, levelClosesOf } from '../support/brackets.js';
import { escapeRegex, isJsPath, isTestPath, perInput, type TextView } from '../support/files.js';
import { chainEnd, glued } from '../support/statements.js';
import { stateSides, type Hit } from '../support/stateRule.js';

const SWITCH = /\bswitch\s*\(/g;
const IF = /\bif\s*\(/g;
const ELSE_IF = /^\s*else\s+if\s*\(/;

interface Discriminant { member: string; subject: string }

/** The discriminant `subject.member` (or a bare `member`) of an expression, when `member` is a configured name. */
const discriminantRe = (members: readonly string[]): RegExp =>
    new RegExp(String.raw`^((?:[\w$]+\s*\??\.\s*)*)(${members.map(escapeRegex).join('|')})$`);

const compiled = (input: RuleInput): { member: RegExp; min: number } =>
    perInput(input, 'kindSwitch', () => ({ member: discriminantRe(input.registries.kindSwitch.members), min: input.registries.kindSwitch.minBranches }));

function discriminantOf(expr: string, member: RegExp): Discriminant | undefined {
    const m = member.exec(expr.replace(/\s+/g, ''));
    return m ? { member: m[2]!, subject: `${m[1]}${m[2]}` } : undefined;
}

/**
 * `x.kind === 'a'` / `'a' == x.kind` → the discriminant; anything else (an `&&`, a non-literal) → undefined.
 * Whitespace is stripped FIRST (as {@link discriminantOf} does), so the operand class holds no `\s` and the match
 * cannot backtrack over a long run of spaces.
 */
const COMPARISON = /^(?:([\w$.?]+)===?(['"`])[^'"`]*\2|(['"`])[^'"`]*\3===?([\w$.?]+))$/;
function comparedMember(condition: string, member: RegExp): Discriminant | undefined {
    const m = COMPARISON.exec(condition.replace(/\s+/g, ''));
    const side = m?.[1] ?? m?.[4];
    return side === undefined ? undefined : discriminantOf(side, member);
}

/** A string-literal `case` label starting exactly at the sticky index. */
const CASE_AT = /case\s+['"`]/y;

/** String-literal `case` labels directly in the switch body `{` at `brace` … `}` at `end`; a nested block or call is skipped whole. */
function topLevelCases(view: TextView, brace: number, end: number): number {
    const { bare, code } = view;
    let cases = 0;
    for (let i = brace + 1; i < end; i++) {
        const ch = bare[i];
        if (ch === '{' || ch === '(' || ch === '[') {
            const close = closeOf(view, i);
            if (close < 0) break;
            i = close;
        } else if (ch === 'c' && !/[\w$]/.test(bare[i - 1] ?? '')) {
            CASE_AT.lastIndex = i;
            if (CASE_AT.test(code)) cases++;
        }
    }
    return cases;
}

/** Offset just past the statement or block that starts after `at` (an `if (…)`'s close paren). */
function bodyEnd(view: TextView, at: number): number {
    const { bare } = view;
    let i = at + 1;
    while (i < bare.length && /\s/.test(bare[i]!)) i++;
    if (bare[i] === '{') { const close = closeOf(view, i); return close < 0 ? bare.length : close + 1; }
    return chainEnd(bare, i, levelClosesOf(view)) + 1;
}

function switchHits(view: TextView, member: RegExp, min: number): Hit[] {
    const { bare, code } = view;
    const hits: Hit[] = [];
    for (const m of bare.matchAll(SWITCH)) {
        if (glued(bare, m.index)) continue;
        const open = m.index + m[0].length - 1, close = closeOf(view, open);
        const d = close < 0 ? undefined : discriminantOf(code.slice(open + 1, close), member);
        if (!d) continue;
        const brace = bare.indexOf('{', close);
        const end = brace < 0 ? -1 : closeOf(view, brace);
        if (end < 0) continue;
        const cases = topLevelCases(view, brace, end);
        if (cases >= min) hits.push({ offset: m.index, length: close - m.index + 1, key: `switch:${d.member}`, params: { member: d.subject, branches: cases } });
    }
    return hits;
}

function ifChainHits(view: TextView, member: RegExp, min: number): Hit[] {
    const { bare, code } = view;
    const hits: Hit[] = [];
    for (const m of bare.matchAll(IF)) {
        if (glued(bare, m.index) || /\belse\s*$/.test(bare.slice(Math.max(0, m.index - 12), m.index))) continue;
        let open = m.index + m[0].length - 1, close = closeOf(view, open);
        const first = close < 0 ? undefined : comparedMember(code.slice(open + 1, close), member);
        if (!first) continue;
        let branches = 1;
        for (;;) {
            const after = bodyEnd(view, close);
            const next = ELSE_IF.exec(bare.slice(after, after + 200));
            if (!next) break;
            open = after + next[0].length - 1;
            close = closeOf(view, open);
            if (close < 0 || comparedMember(code.slice(open + 1, close), member)?.subject !== first.subject) break;
            branches++;
        }
        if (branches >= min) {
            const header = closeOf(view, m.index + m[0].length - 1);
            hits.push({ offset: m.index, length: header - m.index + 1, key: `if-chain:${first.member}`, params: { member: first.subject, branches } });
        }
    }
    return hits;
}

function hitsOf(view: TextView, input: RuleInput): Hit[] {
    const { member, min } = compiled(input);
    return [...switchHits(view, member, min), ...ifChainHits(view, member, min)];
}

export const kindSwitch: DeltaRule = {
    id: 'kind-switch',
    version: 1,
    dimension: 'ilities.maintainability',
    reads: ['content'],
    derive(input) {
        return stateSides(kindSwitch, { files: (p) => isJsPath(p) && !isTestPath(p), hits: hitsOf, severity: 'warn' }, input);
    },
};
