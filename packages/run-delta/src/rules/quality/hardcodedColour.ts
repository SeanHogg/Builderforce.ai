/**
 * rules/quality/hardcodedColour.ts — `hardcoded-colour` (ilities.interaction-capability, warn; engineering standard
 * `theme-tokens`): a literal colour in a UI source file (`registries.ui`; `.tsx` / `.ts` / `.jsx` / `.css` / `.scss`)
 * that paints in BOTH themes: a hex outside a `var(--token, <fallback>)` fallback, a `--token:` declaration and an
 * `#id` selector, or an `rgb()` / `hsl()` call in a colour slot (outside a fallback or gradient). Colours come from
 * theme tokens.
 *
 * The detection is `colourLiterals` in `support/uiLiterals.mjs`, the SAME implementation
 * `frontend/scripts/check-design-scale.mjs` runs (numeric character references blanked first, length-preserving), read
 * with its explicit `hex: 'painting'` scope (the guard keeps its own `any` reading: every hex in a file counts). A
 * file a literal colour is CORRECT in (`registries.ui.colourExempt`, by default that guard's `COLOUR_EXEMPT` list:
 * where tokens are declared, documents opened outside the app, consumers that never read CSS) is not read. It reads
 * the comment-masked code, so a colour in a comment never counts.
 *
 * Ratcheted by `stateSides`: a colour already on the before side persists; only one the run introduced is reported.
 */

import type { DeltaRule, RuleInput } from '../../contract.js';
import { perInput, type TextView } from '../support/files.js';
import { isUiPath } from '../support/pathGlobs.js';
import { stateSides, type Hit } from '../support/stateRule.js';
import { blankCharacterReferences, colourLiterals } from '../support/uiLiterals.mjs';

const UI_SOURCE = /\.(?:[cm]?[jt]sx?|s?css)$/;

/** Whether the repo `path` is one a literal colour is correct in (`registries.ui.colourExempt`, compiled once per input). */
function colourExempt(input: RuleInput, path: string): boolean {
    const patterns = perInput(input, 'colourExempt', () => input.registries.ui.colourExempt.map((s) => new RegExp(s)));
    const repoPath = path.replace(/\\/g, '/');
    return patterns.some((re) => re.test(repoPath));
}

const hitsOf = (view: TextView): Hit[] =>
    colourLiterals(blankCharacterReferences(view.code), { hex: 'painting' }).map((c) => ({
        offset: c.index, length: c.length, key: `colour:${c.literal}`, params: { literal: c.literal },
    }));

export const hardcodedColour: DeltaRule = {
    id: 'hardcoded-colour',
    // 3: the built-in exemptions name the frontend's own files (`frontend/src/…`), not any `…/src/` suffix.
    version: 3,
    dimension: 'ilities.interaction-capability',
    reads: ['content'],
    derive(input) {
        const files = (p: string) => UI_SOURCE.test(p) && isUiPath(input, p) && !colourExempt(input, p);
        return stateSides(hardcodedColour, { files, hits: hitsOf, severity: 'warn' }, input);
    },
};
