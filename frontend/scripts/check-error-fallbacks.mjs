#!/usr/bin/env node
/**
 * No hardcoded-English error fallbacks on a surface a person reads.
 *
 * `faultMessage(e, 'Create failed')` and `e instanceof Error ? e.message : 'Save
 * failed'` were written at 184 sites, each with its own English sentence — so a
 * rejection that carried no message of its own reached a German, French, Spanish
 * or Chinese reader in English. The fallback is only ever shown when the error says
 * nothing, so it never needed to be specific; it needed to be translated.
 *
 * The two doors:
 *   - a surface a PERSON reads → `useErrorMessage()` / `useErrorText()` from
 *     `@/i18n/useErrorMessage` (one fallback, `common.actionFailed`), or
 *     `faultMessage(e, t('someKey'))` where a surface has a more specific message;
 *   - a tool result the MODEL reads → `toolErrorMessage(e, 'English fallback')`
 *     from `@/lib/toolErrorMessage`, which names the English as deliberate.
 *
 * Flagged, anywhere under `src/` outside tests:
 *   1. `faultMessage(…, '<literal>')` / `faultText(…, '<literal>')` — a string or
 *      template literal as the fallback argument (an empty `''` is not prose);
 *   2. `… instanceof Error ? … : '<literal>'` — a literal on the else arm.
 *
 * Flagged in a COMPONENT FILE (a `.tsx`, or a `.ts` that imports from `react` —
 * a hook module):
 *   3. a BARE `faultMessage(e)` / `faultText(e)` — one argument, no fallback.
 *      It has no English literal of its own, but it still shows English: a
 *      request that never reached the server throws an `ApiTransportError`
 *      whose message is the engineer-facing sentence the Quality feed files
 *      (English BY DESIGN), and only `useErrorMessage()` reads that as the
 *      localized `globalError.transport.<reason>`. ~200 such sites were migrated
 *      on 2026-09-12. A plain lib function has no hook to call — it takes the
 *      message function from its caller, or returns a code the caller translates.
 *
 * ZERO baseline, not a ratchet: every site was migrated on 2026-09-12.
 */
import { checkOne } from './fileRules.mjs';
checkOne('check:error-fallbacks');
