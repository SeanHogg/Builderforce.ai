/**
 * `'use client'` marks a BOUNDARY: the module where a server component's import
 * crosses into client code. A module imported only from the client side is client
 * code already; a directive on it marks nothing, and it is what used to drive the
 * retired `'use client' files` count ratchet (1001 files, 710 of them redundant)
 * into failing builds whenever a feature added a component. So the rule is now the
 * boundary itself: a directive must have a server-side importer, or no importer at
 * all (an entry — a page, a layout, `error.tsx`), or this check fails.
 *
 * "Client side" is computed, not read off the directive: a module is client side if
 * it carries the directive, or if it has importers and every one of them is client
 * side (a barrel or helper reached only from client code). Least fixpoint, so a
 * cycle with no client entry stays server side — the conservative answer.
 *
 * Importers are static `import`/`export … from` and dynamic `import()` in
 * production modules under `src/`. Tests are not importers. A type-only import from
 * a server module still counts as a server importer — conservative again: it keeps
 * a directive that could go, never strips one that must stay.
 *
 * Reusing a component from a server module: add the directive back. Next fails the
 * build loudly if a server import reaches hooks without one, so this cannot ship a
 * broken page — and this check will then (correctly) consider it a boundary.
 *
 *   node scripts/check-redundant-use-client.mjs         # report, exit 1 if any
 *   node scripts/check-redundant-use-client.mjs --fix   # strip them
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkOne, checkFileRules } from './fileRules.mjs';
import { clientBoundaryRule, DIRECTIVE } from './lib/clientBoundaryRule.mjs';

if (process.argv.includes('--fix')) {
  const [{ findings }] = checkFileRules([clientBoundaryRule]);
  for (const finding of findings) {
    const path = fileURLToPath(new URL('../../' + finding.file, import.meta.url));
    writeFileSync(path, readFileSync(path, 'utf8').replace(DIRECTIVE, ''));
  }
  console.log('Removed redundant directives in ' + findings.length + ' files.');
} else {
  checkOne(clientBoundaryRule.id);
}
