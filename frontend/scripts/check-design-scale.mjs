#!/usr/bin/env node
/**
 * Design-scale ratchets (PRD 21 §2.9 item 3).
 *
 * The token guard beside this one proves every `var(--x)` resolves. It cannot
 * see the two failures that actually keep the design system unadopted, because
 * neither is invalid CSS:
 *
 *   - **A literal hex.** `#0a0f1a` renders identically in both themes, so a
 *     surface written that way is legible in the one the author had open and
 *     wrong in the other. 403 files carried one when this landed, then 341.
 *     **It is zero now**, and the count is no longer the mechanism: every file
 *     that still contains a hex is in `COLOUR_EXEMPT` (uiLiterals.mjs) with a written
 *     reason, and anything else fails. A NUMBER lets 341 sit there looking like
 *     progress; a LIST forces the next person to say out loud why their literal
 *     is one of the handful of cases where a token genuinely cannot reach.
 *   - **An off-scale radius.** §2.4 documents five values (6 / 8 / 12 / 16 /
 *     full). 2,086 corners were off it; 9 are now, and each of those is a live
 *     expression rather than a literal. Most of the debt turned out to be
 *     `borderRadius: 8` — the right SIZE typed as a number, so the scale was
 *     being followed and never named.
 *
 * The radius ratchet stays SHRINK-ONLY: it fails when the count goes UP, and
 * also when it comes in BELOW its baseline without the baseline following — which
 * is what stops a ratchet from quietly going slack.
 *
 * §5 E6: "This is the item that makes the rest permanent. It lands with the
 * migration, not after it." Run via `npm run check:design-scale`; wired into
 * `npm test` beside the token guard.
 *
 * ## What the sweep taught, and what this guard now catches because of it
 *
 * Replacing a literal with a token is not always right, and four ways of getting
 * it wrong were found IN THE TREE, each shipped by an earlier pass of this same
 * migration. They are why `COLOUR_EXEMPT` is a list of reasons rather than a
 * list of paths:
 *
 *   1. A consumer that never reads our CSS. `xterm` paints its own canvas from a
 *      JS theme object; the cursor had been set to `var(--text-on-accent)` and
 *      simply vanished. Same class: `<meta name="theme-color">`, read by the
 *      browser chrome before a stylesheet exists.
 *   2. A document opened somewhere else. A print sheet, a downloadable landing
 *      page, a generated React Native scaffold — `borderRadius:
 *      'var(--radius-xl)'` is not even a number to React Native.
 *   3. A control whose VALUE must be a colour. `<input type="color">` accepts
 *      `#rrggbb` and nothing else; given a `var()` it silently shows black and
 *      writes black the moment it is touched.
 *   4. A cycle. `--text-primary: var(--text-primary)` inside a scope that means
 *      to OVERRIDE it is invalid at computed-value time, and takes the token away
 *      from every descendant.
 */
import { checkFileRules, reportGuard } from '../../scripts/lib/fileRules.mjs';
import { designScaleRule, BASELINE } from './lib/designScaleRule.mjs';
import { writeTallies, tallyByFile } from './lib/ratchetDelta.mjs';
import { fileURLToPath } from 'node:url';

const [result] = checkFileRules([designScaleRule]);
reportGuard(result);
if (!result.code) {
  const tallies = Object.fromEntries(Object.keys(BASELINE).map(key => [
    key, tallyByFile(result.findings.filter(f => f.key === key).map(f => f.file.slice('frontend/src/'.length))),
  ]));
  writeTallies(fileURLToPath(new URL('.design-scale-tally.json', import.meta.url)), tallies);
}
