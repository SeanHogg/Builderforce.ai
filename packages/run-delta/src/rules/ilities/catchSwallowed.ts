/**
 * rules/ilities/catchSwallowed.ts — `catch-swallowed` (ilities.reliability, warn; C7): an error handler
 * that does nothing — an empty `catch {}` (a comment-only body counts as empty) or a `.catch(…)` handler
 * that is `() => {}`, `() => undefined | null | void 0`, or a bare `noop`. In changed non-test JS/TS.
 * The anchor hashes the handler's header, so editing an unrelated line keeps its identity.
 *
 * Heuristic: text-level; WS4 tree-sitter body facts replace it.
 */

import type { DeltaRule } from '../../contract.js';
import { bodyOf, catchesOf } from '../support/catches.js';
import { isJsPath, isTestPath, matchClose, type TextView } from '../support/files.js';
import { stateSides, type Hit } from '../support/stateRule.js';

const EMPTY_HANDLER = /^\s*(?:(?:async\s+)?(?:\([^()]*\)|[A-Za-z_$][\w$]*)\s*=>\s*(?:\{\s*\}|undefined|null|void\s+0)|noop|_\.noop)\s*$/;
const WAIVER = /\/\/[ \t]*error-logging:[ \t]*\S/g;
const LOG_STATEMENT =
    /^(?:await\s+)?(?:console\.(?:log|info|warn|error|debug|trace)|(?:this\.)?(?:logger|log|_logger)\s*(?:\.|->)\s*\w+|Log::\w+|logger\(\)\s*->\s*\w+|error_log|System\.(?:out|err)\.print\w*|\w+\.printStackTrace|print|logging\.\w+|Console\.Write\w*|debugPrint)\s*\(/;

function logsOnly(body: string): boolean {
    let remaining = body;
    while (remaining) {
        const log = LOG_STATEMENT.exec(remaining);
        if (!log) return false;
        const close = matchClose(remaining, log[0].length - 1);
        if (close < 0) return false;
        const tail = remaining.slice(close + 1);
        if (tail.trim() && !/^[ \t\r]*(?:;|\n)/.test(tail)) return false;
        remaining = tail.trimStart().replace(/^;/, '').trimStart();
    }
    return true;
}

function hitsOf(view: TextView): Hit[] {
    const hits: Hit[] = [];
    for (const site of catchesOf(view)) {
        const waived = [...view.text.slice(site.from, site.to).matchAll(WAIVER)]
            .some(({ index }) => view.isLineCommentAt(site.from + index));
        if (waived) continue;
        const body = bodyOf(view, site).trim();
        const key = site.kind === 'handler'
            ? (EMPTY_HANDLER.test(body) ? '.catch' : undefined)
            : (!body ? 'catch' : logsOnly(body) ? 'catch-log-only' : undefined);
        if (key) hits.push({ offset: site.offset, length: site.length, key });
    }
    return hits;
}

export const catchSwallowed: DeltaRule = {
    id: 'catch-swallowed',
    version: 2,
    dimension: 'ilities.reliability',
    reads: ['content'],
    derive(input) {
        return stateSides(catchSwallowed, { files: (p) => isJsPath(p) && !isTestPath(p), hits: hitsOf, severity: 'warn' }, input);
    },
};
