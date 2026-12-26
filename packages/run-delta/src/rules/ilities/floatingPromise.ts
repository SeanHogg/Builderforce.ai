/**
 * rules/ilities/floatingPromise.ts — `floating-promise` (ilities.reliability, warn; C7): an expression
 * statement that starts a promise nobody awaits, returns, assigns or handles — a bare `fetch(…)`
 * statement, or a `.then(…)` chain with no `.catch(…)` and no rejection handler (`.then(ok, fail)`) — so a
 * rejection is unhandled. `void p` is the explicit opt-out; an object property value (`{ a: p.then(x) }`)
 * is held, not floating. Semicolon-free code is read with ASI statement boundaries. In changed non-test JS/TS.
 *
 * Heuristic: text-level, no types (a non-promise `.then` method would be flagged); WS4 type-aware facts
 * replace it.
 */

import type { DeltaRule } from '../../contract.js';
import { closeOf, levelClosesOf } from '../support/brackets.js';
import { firstAtOrAfter, isJsPath, isTestPath, type TextView } from '../support/files.js';
import { stateSides, type Hit } from '../support/stateRule.js';
import { chainEnd, glued, occursIn, statementStart, startsStatement } from '../support/statements.js';

/** Statements that are not a bare promise expression. */
const NOT_EXPRESSION = /(?:await|return|yield|void|const|let|var|throw|export|import|if|for|while|switch|case|default|else|do|try|catch|finally|function|class|async|new|delete|typeof|type|interface|enum|declare|abstract|private|public|protected|static|readonly|get|set|module|namespace)\b/y;
const ASSIGNMENT = /[\w$.[\]\s]*(?:\?\?|&&|\|\||[^=!<>])=(?![=>])/y;
/** `key: value` — an object property (or a label), never `a ? b : c` at statement start. */
const PROPERTY = /(?:[\w$]+|'[^']*'|"[^"]*"|\[[^\]]*\])\s*:(?!:)/y;
const FETCH = /fetch\s*\(/y;

const THEN = /\.\s*then\s*\(/g;
const CATCH = /\.\s*catch\s*\(/g;
const FOLLOWED_BY_CALL = /\s*\(/y;

/**
 * Candidate offsets, by `indexOf` (no match objects: a generated file can hold tens of thousands of `fetch`):
 * a `fetch(` that starts a statement, and the `.` of every `.then(`.
 */
function candidates(bare: string): number[] {
    const out: number[] = [];
    for (let i = bare.indexOf('fetch'); i >= 0; i = bare.indexOf('fetch', i + 5)) {
        FOLLOWED_BY_CALL.lastIndex = i + 5;
        if (!glued(bare, i) && FOLLOWED_BY_CALL.test(bare) && startsStatement(bare, i)) out.push(i);
    }
    for (let i = bare.indexOf('then'); i >= 0; i = bare.indexOf('then', i + 4)) {
        if (/[\w$]/.test(bare[i + 4] ?? '')) continue;
        FOLLOWED_BY_CALL.lastIndex = i + 4;
        if (!FOLLOWED_BY_CALL.test(bare)) continue;
        let d = i - 1;
        while (d >= 0 && /\s/.test(bare[d]!)) d--;
        if (bare[d] === '.') out.push(d);
    }
    return out.sort((a, b) => a - b);
}

// A strictly matched call has strictly matched children. Jump over each child so
// nested callbacks cost one scan in total. Like topLevelArgs, count an empty
// argument before a comma, but not the empty tail after a trailing comma.
function hasSecondArgument(view: TextView, open: number, close: number): boolean {
    let comma = false;
    for (let i = open + 1; i < close; i++) {
        const ch = view.bare[i]!;
        if (comma && !/\s/.test(ch)) return true;
        if (ch === ',') comma = true;
        else if (ch === '(' || ch === '[' || ch === '{') i = closeOf(view, i);
    }
    return false;
}

/** Whether some `.then(` of the statement `[s, e)` passes a rejection handler (a second argument). */
function thenHandles(view: TextView, s: number, e: number): boolean {
    const { bare } = view;
    const handling = view.memo('floatingPromise:handling', () => [...bare.matchAll(THEN)].filter((m) => {
        const open = m.index + m[0].length - 1, close = closeOf(view, open);
        return close > 0 && hasSecondArgument(view, open, close);
    }).map((m) => ({ offset: m.index })));
    const first = handling[firstAtOrAfter(handling, s)];
    return first !== undefined && first.offset < e;
}

function hitsOf(view: TextView): Hit[] {
    const { bare } = view;
    const hits: Hit[] = [];
    const seen = new Set<number>();
    for (const at of candidates(bare)) {
        let s = statementStart(bare, at);
        if (s > 0 && (bare[s - 1] === '(' || bare[s - 1] === '[')) continue; // an argument, not a statement
        while (s < at && /\s/.test(bare[s]!)) s++;
        if (seen.has(s)) continue;
        seen.add(s);
        NOT_EXPRESSION.lastIndex = s;
        if (NOT_EXPRESSION.test(bare)) continue;
        const e = chainEnd(bare, s, levelClosesOf(view));
        // A statement running to the end of the file is matched in place: no copy of the rest of the file for each one.
        const [text, from] = e === bare.length ? [bare, s] : [bare.slice(s, e), 0];
        const opensWith = (re: RegExp): boolean => { re.lastIndex = from; return re.test(text); };
        if (opensWith(ASSIGNMENT) || opensWith(PROPERTY)) continue;
        const key = opensWith(FETCH) ? 'fetch'
            : occursIn(view, THEN, s, e) && !occursIn(view, CATCH, s, e) && !thenHandles(view, s, e) ? 'then' : undefined;
        if (key) hits.push({ offset: s, length: Math.min(e - s, 120), key });
    }
    return hits;
}

export const floatingPromise: DeltaRule = {
    id: 'floating-promise',
    version: 3,
    dimension: 'ilities.reliability',
    reads: ['content'],
    derive(input) {
        return stateSides(floatingPromise, { files: (p) => isJsPath(p) && !isTestPath(p), hits: hitsOf, severity: 'warn' }, input);
    },
};
