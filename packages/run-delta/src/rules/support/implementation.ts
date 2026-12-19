/**
 * rules/support/implementation.ts — which changed file is "the implementation", and whether the run changed its
 * behaviour. Shared by `untested-change` (a changed implementation no changed test touches) and
 * `regression-test-missing` (a behaviour change with no new `regression:` test).
 *
 *  - {@link isImplementation}: a JS/TS file that is not a test, snapshot, `.d.ts`, script, config module or type-only
 *    module, and declares runtime code (a function, variable, class, enum or arrow) on its after side;
 *  - {@link codeChanged}: its comment-masked code differs ignoring whitespace (new file: yes);
 *  - {@link statementsChanged}: the same, with static import / re-export statements blanked too: a change to what a
 *    file imports is wiring, not behaviour.
 */

import { filePairs, isJsPath, isSnapshotPath, isTestPath, type FilePair, type TextView } from './files.js';
import { importsOf } from './imports.js';
import { isScriptPath } from './scripts.js';

/** Config modules (`vite.config.ts`, `config/x.ts`, `.eslintrc.js`): behaviour is configuration, not code under test. */
const CONFIG = /(^|\/)(?:[^/]+\.config\.[cm]?[jt]s|config\/[^/]+|\.[^/]*rc\.[cm]?[jt]s)$/;
/** Type-only modules by name (`types.ts`, `x.types.ts`, `types/…`). */
const TYPES_ONLY_PATH = /(^|\/)(?:types?\.[cm]?ts|[^/]+\.types?\.[cm]?ts|types\/[^/]+)$/;
/** A module with runtime code declares a value: a function, a variable, a class, an enum or an arrow. */
const DECLARES_CODE = /(?<![\w$.])(?:function|const|let|var|class|enum)\s|=>/;

/** A changed implementation file (see the module note); a deleted file (no after side) never is. */
export function isImplementation(p: FilePair): p is FilePair & { after: TextView } {
    if (!p.after || !isJsPath(p.path) || isTestPath(p.path) || isSnapshotPath(p.path) || /\.d\.[cm]?ts$/.test(p.path)) return false;
    return !isScriptPath(p.path) && !CONFIG.test(p.path) && !TYPES_ONLY_PATH.test(p.path) && DECLARES_CODE.test(p.after.bare);
}

/** Its code changed (comments and whitespace do not count); a new file has. */
export const codeChanged = (p: FilePair & { after: TextView }): boolean =>
    !p.before || !sameIgnoringWhitespace(p.before.code, p.after.code);

/** Its statements changed (comments, whitespace and static imports do not count); a new file's have. */
export const statementsChanged = (p: FilePair & { after: TextView }): boolean =>
    !p.before || !sameIgnoringWhitespace(withoutImports(p.before), withoutImports(p.after));

/** Every changed implementation file whose statements changed, in path order. */
export const behaviourChanges = (input: Parameters<typeof filePairs>[0]): Array<FilePair & { after: TextView }> =>
    filePairs(input).filter(isImplementation).filter(statementsChanged);

/** A static `import … from 's'` / `export … from 's'` / `import 's'` (not `import()` / `require()`, which are calls). */
const STATIC = /^(?:from|import\s)/;
/** The statement's own terminating `;`, blanked with it so adding an import line does not count as a code change. */
const STATEMENT_END = /^[ \t]*;/;

/** The view's comment-masked code with every static import / re-export statement blanked to spaces. Memoized. */
function withoutImports(view: TextView): string {
    return view.memo('withoutImports', () => {
        const { code } = view;
        let out = '', from = 0;
        for (const imp of importsOf(view)) {
            if (!STATIC.test(code.slice(imp.offset, imp.offset + 7))) continue;
            const k = Math.max(code.lastIndexOf('import', imp.offset), code.lastIndexOf('export', imp.offset));
            const start = k >= from && imp.offset - k < 4000 && !code.slice(k, imp.offset).includes(';') ? k : imp.offset;
            const tail = imp.offset + imp.length;
            const end = tail + (STATEMENT_END.exec(code.slice(tail, tail + 64))?.[0].length ?? 0);
            out += code.slice(from, start) + ' '.repeat(end - start);
            from = end;
        }
        return out + code.slice(from);
    });
}

const isSpace = (c: number): boolean => c === 32 || c === 10 || c === 9 || c === 13;

const CHUNK = 65_536;
/** Only whitespace from `lastIndex` to the end — the same four chars as {@link isSpace} (not Unicode `\s`). */
const BLANK_TAIL = /[ \t\r\n]*$/y;

/** Length of the common prefix (`dir` 1) or suffix (`dir` -1), in native chunk compares then per char. */
function common(a: string, b: string, dir: 1 | -1): number {
    const max = Math.min(a.length, b.length);
    let n = 0;
    const same = (k: number, len: number) => (dir === 1
        ? a.startsWith(b.slice(k, k + len), k)
        : a.endsWith(b.slice(b.length - k - len, b.length - k), a.length - k));
    while (n + CHUNK <= max && same(n, CHUNK)) n += CHUNK;
    while (n < max && (dir === 1 ? a.charCodeAt(n) === b.charCodeAt(n) : a.charCodeAt(a.length - 1 - n) === b.charCodeAt(b.length - 1 - n))) n++;
    return n;
}

/**
 * Equal once all whitespace is dropped. The identical prefix and suffix are skipped natively (backed off to
 * a whitespace boundary), so only the edited middle is walked by the two-pointer pass.
 */
export function sameIgnoringWhitespace(a: string, b: string): boolean {
    if (a === b) return true;
    // Fast path (an edit at the end of the file, the common case): ONE native prefix test, then a whitespace check
    // of the remainder — no per-char walk and no chunk slices over a multi-MB file.
    const [short, long] = a.length <= b.length ? [a, b] : [b, a];
    if (long.startsWith(short)) { BLANK_TAIL.lastIndex = short.length; return BLANK_TAIL.test(long); }
    let start = common(a, b, 1);
    while (start > 0 && !isSpace(a.charCodeAt(start - 1))) start--;
    let tail = Math.min(common(a, b, -1), a.length - start, b.length - start);
    while (tail > 0 && !isSpace(a.charCodeAt(a.length - tail))) tail--;
    const ea = a.length - tail, eb = b.length - tail;
    let i = start, j = start;
    for (;;) {
        while (i < ea && isSpace(a.charCodeAt(i))) i++;
        while (j < eb && isSpace(b.charCodeAt(j))) j++;
        if (i === ea || j === eb) return i === ea && j === eb;
        if (a.charCodeAt(i) !== b.charCodeAt(j)) return false;
        i++; j++;
    }
}
