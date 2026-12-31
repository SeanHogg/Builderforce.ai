import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * regression: the Agent World on the web board was painted in board ink. `.canvasShell` repoints five `--stage-*`
 * roles at the board's own colours (for the board's model and room viewports), and the World inherited them: grey
 * building bodies (`--canvas-muted`), blue roofs (`--canvas-accent`), a `#F1F5F9` sky. The World now takes its own
 * palette back from tokens.css's never-overridden `--stage-world-*` source.
 */

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const CANVAS_CSS = strip(readFileSync(resolve(__dirname, 'CreationCanvas.module.css'), 'utf8'));
const TOKENS_CSS = strip(readFileSync(resolve(__dirname, '../../../../packages/design-system/src/tokens.css'), 'utf8'));

/** The body of the first rule whose selector text starts with `selector`. */
function ruleBody(css: string, selector: string): string {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`no \`${selector}\` rule`);
  const open = css.indexOf('{', start);
  return css.slice(open + 1, css.indexOf('}', open));
}

/** `--name: value` pairs declared directly in a rule body. */
function declarations(body: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const match of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out.set(match[1]!, match[2]!.trim());
  return out;
}

const BOARD = declarations(ruleBody(CANVAS_CSS, '.canvasShell, .canvasPortal {'));
const WORLD = declarations(ruleBody(CANVAS_CSS, '.canvasShell :global(.aw-shell)'));
const ROOT = declarations(ruleBody(TOKENS_CSS, ':root {'));
const BOARD_STAGE_ROLES = [...BOARD.keys()].filter((name) => name.startsWith('--stage-'));

describe('regression: the canvas world no longer takes the board colours', () => {
  it('the board still repaints its own stage roles (its model and room viewports sit on the board)', () => {
    expect(BOARD_STAGE_ROLES).toEqual(expect.arrayContaining(['--stage-bg', '--stage-envelope', '--stage-accent']));
  });

  it('the world shell hands back EVERY stage role the board repaints, from the world source', () => {
    for (const role of BOARD_STAGE_ROLES) {
      const world = role.replace('--stage-', '--stage-world-');
      // The world source, with at most a fallback to the SHELL's `--bf-*` role (never a board token).
      expect(WORLD.get(role), role).toMatch(new RegExp(`^var\\(${world}(, var\\(--bf-[\\w-]+\\))?\\)$`));
    }
  });

  it('no world role resolves to a board colour', () => {
    for (const value of WORLD.values()) expect(value).not.toMatch(/--canvas-|#/);
  });

  it('the scoped rule also covers a world portalled out of the board', () => {
    expect(CANVAS_CSS).toMatch(/\.canvasPortal :global\(\.aw-shell\)/);
  });

  it('tokens.css defines each world source, and the stage role defaults to it', () => {
    for (const role of BOARD_STAGE_ROLES) {
      const world = role.replace('--stage-', '--stage-world-');
      expect(ROOT.has(world), world).toBe(true);
      expect(ROOT.get(role), role).toBe(`var(${world})`);
    }
  });

  it('nothing on the board overrides the world source itself', () => {
    expect(CANVAS_CSS).not.toMatch(/--stage-world-[\w-]+\s*:/);
  });

  it('regression: the same rule covers the object panel\'s full screen, which is itself the portal', () => {
    const start = CANVAS_CSS.indexOf('.canvasShell :global(.aw-shell)');
    const selectors = CANVAS_CSS.slice(start, CANVAS_CSS.indexOf('{', start)).split(',').map((selector) => selector.trim());
    expect(selectors).toContain('.canvasPortal:global(.aw-objfull)');
  });
});
