import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(__dirname, 'globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the first block opened by `selector`. */
function block(selector: string): Map<string, string> {
  const start = css.indexOf('{', css.indexOf(selector));
  const body = css.slice(start + 1, css.indexOf('}', start));
  return new Map([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name!, value!.trim()]));
}

type Rgb = [number, number, number];
const hex = (value: string): Rgb => [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16)) as Rgb;
const over = (rgba: string, ground: Rgb): Rgb => {
  const [r, g, b, alpha] = rgba.match(/[\d.]+/g)!.map(Number);
  return [r!, g!, b!].map((channel, i) => channel * alpha! + ground[i]! * (1 - alpha!)) as Rgb;
};
const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => v / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

const dark = block(':root {');
const themes = { dark, light: new Map([...dark, ...block("html[data-theme='light'] {")]) };

/** The demo cards' accents and the share of the accent their icon's fill is made of, as the cards declare them. */
const demoCards = readFileSync(resolve(__dirname, '../components/demo/DemoShowcase.tsx'), 'utf8');
const demoAccents = [...demoCards.matchAll(/accent: 'var\((--[\w-]+)\)'/g)].map(([, name]) => name!);
const demoTint = Number(/background: color-mix\(in srgb, var\(--card-accent\) (\d+)%/.exec(demoCards)![1]) / 100;

describe.each(Object.entries(themes))('%s theme text contrast', (_name, tokens) => {
  it('regression: accent and muted text reach 4.5:1 on every ground, plain or softly accented', () => {
    const grounds = ['--bg-deep', '--bg-surface', '--bg-elevated'].map((name) => hex(tokens.get(name)!));
    const fills = [...grounds, ...grounds.map((ground) => over(tokens.get('--surface-coral-soft')!, ground))];
    for (const text of ['--coral-bright', '--text-muted']) {
      for (const fill of fills) expect(ratio(hex(tokens.get(text)!), fill), `${text} on ${fill}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('regression: what needs the person is counted in red, with its own text at 4.5:1 on it', () => {
    const badge = css.slice(css.indexOf('.nav-count {'), css.indexOf('}', css.indexOf('.nav-count {')));
    expect(badge).toContain('background: var(--needs-you)');
    expect(badge).toContain('color: var(--on-needs-you)');
    const [red, green, blue] = hex(tokens.get('--needs-you')!);
    expect(red).toBeGreaterThan(1.5 * Math.max(green, blue));
    expect(ratio(hex(tokens.get('--on-needs-you')!), [red, green, blue])).toBeGreaterThanOrEqual(4.5);
  });

  it('regression: every demo card accent reaches 4.5:1 on its card and on its own tint', () => {
    const card = hex(tokens.get('--bg-elevated')!);
    expect(demoAccents).toHaveLength(5);
    for (const accent of demoAccents) {
      const text = hex(tokens.get(accent)!);
      const tint = over(`rgba(${text.join(', ')}, ${demoTint})`, card);
      for (const fill of [card, tint]) expect(ratio(text, fill), `${accent} on ${fill}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
