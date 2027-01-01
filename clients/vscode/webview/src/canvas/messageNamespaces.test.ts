import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canvasImportClosure, canvasPaths, collectCanvasNamespaces } from './messageNamespaces';

/**
 * Guards the trimmed catalogs shipped in the canvas bundle.
 *
 * The namespace list is derived from source, so it cannot go stale — but the
 * derivation itself can: a refactor that renames the entry, or a namespace that
 * exists on the web in only some locales, would silently ship a canvas rendering
 * raw message keys (a missing namespace is not an error in `use-intl`). These
 * assert the derivation still finds the canvas, and that everything it finds is
 * actually translatable in all five languages.
 */

const WEBVIEW_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LOCALES = ['en', 'zh', 'es', 'fr', 'de'] as const;

/**
 * Each of these reads ~120 first-party modules off disk. Warm, that is a second;
 * on the COLD filesystem of a fresh CI checkout the first walk measured 8.4s —
 * past vitest's 5s default, which would fail the VSIX job on a timeout that says
 * nothing about the canvas. The budget is generous on purpose: this asserts a
 * derivation, and its runtime is the filesystem's, not ours.
 */
const CLOSURE_WALK_TIMEOUT_MS = 60_000;

describe('canvas message namespaces', () => {
  it('walks a real import closure from the canvas entry', () => {
    const { entry, frontendSrc } = canvasPaths(WEBVIEW_DIR);
    expect(fs.existsSync(entry), `canvas entry moved: ${entry}`).toBe(true);

    // The canvas pulls in ~120 first-party modules. A closure that collapsed to
    // a handful would mean resolution broke and the trim silently under-ships.
    const closure = canvasImportClosure(entry, frontendSrc);
    expect(closure.length).toBeGreaterThan(80);
  }, CLOSURE_WALK_TIMEOUT_MS);

  it('derives the namespaces the canvas translates, including lazy surfaces', () => {
    const { entry, frontendSrc } = canvasPaths(WEBVIEW_DIR);
    const namespaces = collectCanvasNamespaces(entry, frontendSrc);

    // The board's own namespaces, always reachable.
    expect(namespaces).toEqual(expect.arrayContaining(['creationCanvas', 'canvasCommands', 'common']));
    // And the dynamically-imported surfaces — the ones a static-only walk misses,
    // which would render raw keys the moment a user opened them.
    expect(namespaces).toEqual(expect.arrayContaining(['aiTraining', 'ide', 'evermindStudio']));
  }, CLOSURE_WALK_TIMEOUT_MS);

  it('derives the Knowledge view namespace from its labels adapter', () => {
    const { frontendSrc } = canvasPaths(WEBVIEW_DIR);
    const namespaces = collectCanvasNamespaces(path.join(frontendSrc, 'lib/knowledge/labels.ts'), frontendSrc);
    // Without it the Visualization panel's Knowledge tab rendered raw keys (emptyTitle, reviewFolder…).
    expect(namespaces).toContain('knowledgeGraph');
  }, CLOSURE_WALK_TIMEOUT_MS);

  it('derives the chat run delta card namespace from its labels hook, in every locale', () => {
    const { frontendSrc } = canvasPaths(WEBVIEW_DIR);
    const namespaces = collectCanvasNamespaces(path.join(WEBVIEW_DIR, 'src/chat/runDelta/useRunDeltaLabels.ts'), frontendSrc);
    // Without it the card would render its English defaults in every language.
    expect(namespaces).toContain('runDelta');
    for (const locale of LOCALES) {
      const catalog = JSON.parse(fs.readFileSync(path.join(frontendSrc, `i18n/messages/${locale}.json`), 'utf8')) as Record<string, unknown>;
      expect(catalog.runDelta, `${locale}.json runDelta`).toBeTypeOf('object');
    }
  }, CLOSURE_WALK_TIMEOUT_MS);

  it('regression: the words of the World\'s header are shipped, and translated in every locale', () => {
    const { entry, frontendSrc } = canvasPaths(WEBVIEW_DIR);
    // The location and its details (`useAgentWorldCopy`), then what stands in the details (`SessionDetails`, drawn by the board).
    expect(collectCanvasNamespaces(path.join(frontendSrc, 'lib/knowledge/useAgentWorldCopy.ts'), frontendSrc)).toContain('agentWorldShell');
    expect(collectCanvasNamespaces(entry, frontendSrc)).toEqual(expect.arrayContaining(['sessions', 'creationCanvas']));
    const wordsOf = (locale: string) => {
      const { agentWorldShell, sessions } = JSON.parse(fs.readFileSync(path.join(frontendSrc, `i18n/messages/${locale}.json`), 'utf8')) as Record<string, Record<string, string>>;
      return [agentWorldShell!.sessionDetails, agentWorldShell!.location, agentWorldShell!.worldCrumbTitle, agentWorldShell!.needsYouCount, agentWorldShell!.tabNeedsYou, agentWorldShell!.search, sessions!.renameAria];
    };
    const english = wordsOf('en');
    for (const locale of LOCALES.filter((one) => one !== 'en')) wordsOf(locale).forEach((word, at) => {
      expect(word, `${locale}: ${english[at]}`).toBeTruthy();
      expect(word, locale).not.toBe(english[at]);
    });
  }, CLOSURE_WALK_TIMEOUT_MS);

  it('ships every derived namespace in every locale catalog', () => {
    const { entry, frontendSrc } = canvasPaths(WEBVIEW_DIR);
    const namespaces = collectCanvasNamespaces(entry, frontendSrc);

    for (const locale of LOCALES) {
      const catalog = JSON.parse(
        fs.readFileSync(path.join(frontendSrc, `i18n/messages/${locale}.json`), 'utf8'),
      ) as Record<string, unknown>;
      const missing = namespaces.filter((namespace) => catalog[namespace] === undefined);
      expect(missing, `${locale}.json is missing: ${missing.join(', ')}`).toEqual([]);
    }
  }, CLOSURE_WALK_TIMEOUT_MS);
});
