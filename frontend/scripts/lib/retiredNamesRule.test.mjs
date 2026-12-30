import assert from 'node:assert/strict';
import { test } from 'node:test';
import { retiredNamesRule as rule } from './retiredNamesRule.mjs';

test('regression: retired names are scanned in copy and rendered figures across the web and both extensions', () => {
  const findings = rule.run(new Map([
    ['frontend/src/i18n/messages/en.json', '{"title":"Evermind","download":{"app":{"formerly":"Synapse"}}}'],
    ['clients/vscode/package.nls.de.json', '{"label":"Synapse"}'],
    ['clients/vscode/l10n/bundle.l10n.de.json', '{"Open Synapse":"Öffnen"}'],
    ['clients/chrome/_locales/en/messages.json', '{"open":{"message":"Spawn"}}'],
    ['frontend/src/content/blog/example.md', '~~~js\nSpawn\n~~~\n~~~bf-chart\nWebContainers\n~~~\nStackBlitz WebContainers'],
    ['clients/vscode/package.json', '{"name":"Synapse"}'],
  ]));
  assert.deepEqual(findings.map(f => f.file), [
    'frontend/src/i18n/messages/en.json', 'clients/vscode/package.nls.de.json',
    'clients/vscode/l10n/bundle.l10n.de.json', 'clients/chrome/_locales/en/messages.json',
    'frontend/src/content/blog/example.md',
  ]);
  assert.equal(findings.at(-1).line, 5);
  assert.match(rule.run(new Map([['frontend/src/i18n/messages/fr.json', '{']]))[0].message, /Invalid catalog JSON/);
});
