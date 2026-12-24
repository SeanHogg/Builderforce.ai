import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGES = path.resolve(HERE, '../..');
const FRONTEND_SRC = path.resolve(HERE, '../../../frontend/src');
const TOKENS_CSS = readFileSync(path.join(HERE, 'tokens.css'), 'utf8');

const SKIP_DIRS = new Set(['node_modules', 'dist', '.next', '.builderforce']);
const SOURCE = /\.(ts|tsx|css|mjs)$/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : sourceFiles(path.join(dir, entry.name));
    return SOURCE.test(entry.name) ? [path.join(dir, entry.name)] : [];
  });
}

/** The body of the first top-level rule whose selector line starts with `selector`. */
function ruleBody(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`tokens.css has no \`${selector}\` rule`);
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    if (css[i] === '}' && (depth -= 1) === 0) return css.slice(open + 1, i);
  }
  throw new Error(`tokens.css \`${selector}\` rule is not closed`);
}

describe('regression: ONE --bf-* dialect', () => {
  // The retired spellings. `-error-text` / `-error-bg` / `-warning-*` are different, canonical names: the lookahead keeps them.
  const LEGACY = /--bf-(?:muted|ok|warn|error|bg|accent-text|mono)(?![\w-])|--bf-warn-(?:text|bg|border)(?![\w-])/;
  const THIS_FILE = path.join(HERE, 'tokens.regression.test.ts');

  it('no source file in packages/ or frontend/src uses a legacy --bf-* name', () => {
    const offenders = [...sourceFiles(PACKAGES), ...sourceFiles(FRONTEND_SRC)]
      .filter((file) => file !== THIS_FILE)
      .flatMap((file) => {
        const text = readFileSync(file, 'utf8');
        if (!LEGACY.test(text)) return [];
        return text.split(/\r?\n/).flatMap((line, index) =>
          LEGACY.test(line) ? [`${path.relative(PACKAGES, file)}:${index + 1}  ${line.trim().slice(0, 100)}`] : []);
      });
    expect(offenders).toEqual([]);
  }, process.platform === 'win32' ? 240_000 : 30_000);

  it('the canonical names the legacy ones became are defined by the design system', () => {
    for (const name of ['--bf-text-muted', '--bf-success', '--bf-warning', '--bf-danger', '--bf-surface-2', '--bf-on-accent', '--bf-font-mono']) {
      expect(ruleBody(TOKENS_CSS, ':root'), name).toContain(`${name}:`);
    }
  });
});

describe('regression: --stage-* is defined, in both themes', () => {
  it('resolves the World district, road and building materials in both palettes', () => {
    for (const selector of [':root', "html[data-theme='light']"]) {
      const palette = ruleBody(TOKENS_CSS, selector);
      for (const name of ['district', 'envelope', 'grid', 'ground', 'road', 'plaza', 'wall', 'fog', 'glass', 'shadow']) {
        expect(palette, `${selector} --stage-${name}`).toContain(`--stage-${name}:`);
      }
    }
  });
  it('defines --stage-focus in :root and in html[data-theme=light]', () => {
    expect(ruleBody(TOKENS_CSS, ':root')).toMatch(/--stage-focus:/);
    expect(ruleBody(TOKENS_CSS, "html[data-theme='light']")).toMatch(/--stage-focus:/);
  });

  it('defines every stage token a surface reads, and the room set in both themes', () => {
    const root = ruleBody(TOKENS_CSS, ':root');
    for (const name of ['bg', 'text', 'muted', 'border', 'accent', 'grid', 'grid-section', 'envelope', 'focus', 'recovering', 'desk']) {
      expect(root, `--stage-${name}`).toContain(`--stage-${name}:`);
    }
    const light = ruleBody(TOKENS_CSS, "html[data-theme='light']");
    for (const name of ['sky', 'floor', 'wall', 'table', 'panel', 'chair', 'card', 'body', 'self']) {
      expect(root, `--stage-room-${name} (dark)`).toContain(`--stage-room-${name}:`);
      expect(light, `--stage-room-${name} (light)`).toContain(`--stage-room-${name}:`);
    }
  });

  it('is imported by the app stylesheet, so there is one definition site for the --bf-* bridge', () => {
    const globals = readFileSync(path.join(FRONTEND_SRC, 'app/globals.css'), 'utf8');
    expect(globals).toMatch(/@import\s+['"][^'"]*design-system\/src\/tokens\.css['"]/);
    expect(globals).not.toMatch(/^\s*--bf-text:/m);
  });
});

describe('regression: the tokens.css header tells the truth about the dialect', () => {
  it('names the guard that exists, and does not cite one that does not', () => {
    const header = TOKENS_CSS.slice(0, TOKENS_CSS.indexOf(':root {'));
    expect(header).toContain('src/tokens.regression.test.ts');
    expect(header).not.toContain('legacyDialect.regression.test.ts');
  });

  it('the paired -error-text / -error-bg names the header calls canonical are the ones it defines', () => {
    const root = ruleBody(TOKENS_CSS, ':root');
    expect(root).toContain('--bf-error-text:');
    expect(root).toContain('--bf-error-bg:');
  });
});
