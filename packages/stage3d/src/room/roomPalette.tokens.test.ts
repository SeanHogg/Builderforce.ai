import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ROOM_PALETTES } from './roomSeating';

const TOKENS_CSS = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../design-system/src/tokens.css'), 'utf8');

/** `--stage-room-<name>: <value>;` declarations inside the rule that starts with `selector`. */
function roomTokens(selector: string): Record<string, string> {
  const start = TOKENS_CSS.indexOf(`${selector} {`);
  const body = TOKENS_CSS.slice(TOKENS_CSS.indexOf('{', start) + 1, TOKENS_CSS.indexOf('\n}', start));
  return Object.fromEntries([...body.matchAll(/--stage-room-([a-z]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]!.trim()]));
}

describe('room palette tokens', () => {
  it.each([['dark', ':root'], ['light', "html[data-theme='light']"]] as const)(
    'regression: the %s palette in roomSeating is the --stage-room-* set in tokens.css',
    (theme, selector) => {
      const { sky, floor, wall, table, panel, chair, card, body, self } = ROOM_PALETTES[theme];
      expect(roomTokens(selector)).toEqual({ sky, floor, wall, table, panel, chair, card, body, self });
    },
  );
});
