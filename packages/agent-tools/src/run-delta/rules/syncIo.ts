/**
 * rules/syncIo.ts — `sync-io` (performance, warn; C6.1 `sync-io-on-hot-path`, without the reachability
 * filter yet): a blocking `*Sync(` fs or child_process call in a changed, non-test JS/TS file, over
 * masked source.
 *
 * Heuristic: text-level, not yet limited to code reachable from an entry point; WS4 tree-sitter call
 * facts replace it.
 */

import type { DeltaRule } from '../contract.js';
import { isJsPath, isTestPath, type TextView } from './support/files.js';
import { isEntryScriptPath } from './support/scripts.js';
import { bracketsOf } from './support/brackets.js';
import { regexHits, stateSides } from './support/stateRule.js';

/** The blocking fs / child_process calls (rule data). */
export const SYNC_IO_CALLS: readonly string[] = [
    'accessSync', 'appendFileSync', 'chmodSync', 'copyFileSync', 'cpSync', 'execFileSync', 'execSync', 'existsSync',
    'lstatSync', 'mkdirSync', 'mkdtempSync', 'openSync', 'readFileSync', 'readSync', 'readdirSync', 'readlinkSync',
    'realpathSync', 'renameSync', 'rmSync', 'rmdirSync', 'spawnSync', 'statSync', 'symlinkSync', 'truncateSync',
    'unlinkSync', 'writeFileSync', 'writeSync',
];

const CALL = new RegExp(`(?<![\\w$])(${SYNC_IO_CALLS.join('|')})\\s*\\(`, 'g');

// A return annotation alone could be the colon in a ternary. Require a
// typed first parameter as well, including on multiline overload signatures.
function isSignature(view: TextView, open: number): boolean {
    if (!/\.[cm]?tsx?$/i.test(view.sidePath)) return false;
    const close = bracketsOf(view)[open] ?? -1;
    if (close < 0 || !/^\s*:/.test(view.structure.slice(close + 1))) return false;
    return /^\s*(?:\.\.\.)?[\w$]+\s*\??\s*:/.test(view.structure.slice(open + 1, close));
}

export const syncIo: DeltaRule = {
    id: 'sync-io',
    version: 3,
    dimension: 'performance',
    reads: ['content'],
    derive(input) {
        return stateSides(syncIo, {
            files: (p) => isJsPath(p) && !isTestPath(p) && !isEntryScriptPath(p),
            hits: (view) => view.text.startsWith('#!') || !view.text.includes('Sync') ? [] : regexHits(CALL, view.structure)
                .filter(({ offset, match }) => !isSignature(view, offset + match[0].length - 1))
                .map(({ offset, match }) => ({ offset, length: match[0].length, key: match[1]! })),
            severity: 'warn',
        }, input);
    },
};
