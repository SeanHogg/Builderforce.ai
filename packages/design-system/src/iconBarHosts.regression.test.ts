import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (file: string) => readFileSync(path.join(REPO, file), 'utf8');

/** An import statement (`import '…'` or `@import '…'`) of a path that ends in `target`. */
const importing = (target: string) => new RegExp(`^@?import\\s+['"][^'"]*${target.replace(/[.]/g, '\\.')}['"]`, 'm');
const ICON_BAR = importing('design-system/src/iconBar.css');

describe('regression: every host that draws <IconBar> loads its stylesheet', () => {
  it('the web app, through globals.css', () => {
    expect(read('frontend/src/app/globals.css')).toMatch(ICON_BAR);
  });

  it('the VS Code webview, whose one stylesheet starts from the same globals.css', () => {
    expect(read('clients/vscode/webview/src/main.tsx')).toMatch(importing('@/app/globals.css'));
  });

  it('the Chrome side panel', () => {
    expect(read('clients/chrome/src/sidepanel/main.tsx')).toMatch(importing('@builderforce/design-system/iconBar.css'));
  });

  it('the knowledge view harness', () => {
    expect(read('packages/knowledge-graph-view/harness/main.tsx')).toMatch(ICON_BAR);
  });

  it('and the side panel, which brings its own palette, defines every token the stylesheet reads', () => {
    const panel = read('clients/chrome/src/sidepanel/panel.css');
    const used = new Set([...read('packages/design-system/src/iconBar.css').matchAll(/var\((--bf-[\w-]+)\)/g)].map((match) => match[1]!));
    expect(used.size).toBeGreaterThan(0);
    expect([...used].filter((name) => !panel.includes(`${name}:`))).toEqual([]);
  });
});
