/**
 * rules/quality/hardcodedUiString.ts — `hardcoded-ui-string` (ilities.interaction-capability, warn; engineering
 * standard `i18n`): a JSX text node with letters, or a user-facing attribute (`registries.ui.textAttributes`:
 * `placeholder`, `aria-label`, `title`, `alt`, `label`) holding a double-quoted literal, not routed through the i18n
 * call. JSX / TSX files under the UI paths (`registries.ui`) only.
 *
 * The detection — including its exemptions (i18n catalogs, tests, declarations, translated nodes, code-like and
 * single-token text, type-level lines) — is `findHardcodedStrings` / `isGuardedPath` in `support/uiLiterals.mjs`,
 * the SAME implementation `frontend/scripts/check-hardcoded-strings.mjs` runs; this rule only anchors its findings. It
 * reads attribute names with the explicit `boundary: 'own'` (a `data-title` / `data-label` is data, never copy); the
 * frontend guard keeps its own `word` reading.
 *
 * Ratcheted by `stateSides`: a string already on the before side persists; only one the run introduced is reported.
 */

import type { DeltaRule, RuleInput } from '../../contract.js';
import type { TextView } from '../support/files.js';
import { isUiPath } from '../support/pathGlobs.js';
import { stateSides, type Hit } from '../support/stateRule.js';
import { findHardcodedStrings, isGuardedPath } from '../support/uiLiterals.mjs';

function hitsOf(view: TextView, input: RuleInput): Hit[] {
    const starts = view.lineStarts();
    return findHardcodedStrings(view.text, { attributes: input.registries.ui.textAttributes, boundary: 'own' }).map((f) => {
        const start = starts[f.ln - 1] ?? 0;
        const at = view.lineText(start).indexOf(f.text);
        return { offset: start + Math.max(0, at), length: f.text.length, key: `${f.kind}:${f.text}`, params: { kind: f.kind, text: f.text } };
    });
}

export const hardcodedUiString: DeltaRule = {
    id: 'hardcoded-ui-string',
    version: 1,
    dimension: 'ilities.interaction-capability',
    reads: ['content'],
    derive(input) {
        return stateSides(hardcodedUiString, { files: (p) => isGuardedPath(p) && isUiPath(input, p), hits: hitsOf, severity: 'warn' }, input);
    },
};
