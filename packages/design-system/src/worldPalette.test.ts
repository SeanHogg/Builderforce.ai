import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/* The World palette (WP-B): the mockup's `.builderforce/design/agent-world.html` values, in both themes, and the
   ordered site / agent sets code indexes. Contrast is checked here so a retuned hue cannot sink into the ground. */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TOKENS_CSS = readFileSync(path.join(HERE, 'tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function palette(selector: string): Map<string, string> {
  const start = TOKENS_CSS.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`tokens.css has no \`${selector}\` rule`);
  const open = TOKENS_CSS.indexOf('{', start);
  const body = TOKENS_CSS.slice(open + 1, TOKENS_CSS.indexOf('}', open));
  return new Map([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
}

const DARK = palette(':root');
const LIGHT = palette("html[data-theme='light']");
/** A theme's value: its own declaration, else the dark default it inherits. */
const read = (theme: Map<string, string>, name: string) => theme.get(name) ?? DARK.get(name);

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const SITES = [1, 2, 3, 4, 5, 6].map((n) => `--stage-site-${n}`);
const AGENTS = [1, 2, 3, 4, 5, 6, 7].map((n) => `--stage-agent-${n}`);

describe('the World palette', () => {
  it('takes the mockup world background, room floor and focus in each theme', () => {
    expect(DARK.get('--stage-world-bg')).toBe('#161b22');
    expect(LIGHT.get('--stage-world-bg')).toBe('#eef1f5');
    expect(DARK.get('--stage-room-floor')).toBe('#343e4c');
    expect(LIGHT.get('--stage-room-floor')).toBe('#e9edf2');
    expect(DARK.get('--stage-focus')).toBe('#8fd3ff');
    expect(LIGHT.get('--stage-focus')).toBe('#0a58ca');
    expect(LIGHT.get('--stage-glass')).toBe('rgb(255 255 255 / 92%)');
  });

  it('starts the site set on the mockup roof colours (shop orange, docs teal)', () => {
    expect(DARK.get('--stage-site-1')).toBe('#ff7a59');
    expect(DARK.get('--stage-site-2')).toBe('#5ad1c9');
    expect(DARK.get('--stage-roof')).toBe('var(--stage-site-1)');
  });

  it('starts the agent set on the mockup PALETTE order', () => {
    expect(AGENTS.map((name) => DARK.get(name))).toEqual(['#4c8dff', '#22b8c7', '#e0a429', '#a371f7', '#2fb36b', '#46c486', '#7bd389']);
  });

  it('defines every world role a scene reads', () => {
    for (const name of ['ground', 'ground-ring', 'fog', 'sky', 'light-sky', 'light-ground', 'building-body', 'roof', 'hud-bg', 'hud-text', 'hud-border', 'add-bg', 'del-bg']) {
      expect(DARK.has(`--stage-${name}`), `--stage-${name}`).toBe(true);
    }
    for (const name of ['--stage-ground-ring', '--stage-add-bg', '--stage-del-bg', ...SITES, ...AGENTS]) {
      expect(LIGHT.has(name), `${name} (light)`).toBe(true);
    }
  });

  for (const [theme, values] of [['dark', DARK], ['light', LIGHT]] as const) {
    it(`every site and agent colour clears 3:1 against the ${theme} ground, ring and plaza`, () => {
      for (const name of [...SITES, ...AGENTS]) {
        for (const surface of ['--stage-ground', '--stage-ground-ring', '--stage-plaza']) {
          const ratio = contrast(read(values, name)!, read(values, surface)!);
          expect(ratio, `${theme} ${name} on ${surface}`).toBeGreaterThanOrEqual(3);
        }
      }
    });
  }
});
