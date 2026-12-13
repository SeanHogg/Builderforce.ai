import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ROOM_TOKENS, composeRoomPalette, type RoomColorRole } from './roomSeating';

const TOKENS_CSS = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../design-system/src/tokens.css'), 'utf8');

/** `--stage-room-<name>: <value>;` declarations inside the rule that starts with `selector`. */
function roomTokens(selector: string): Record<string, string> {
  const start = TOKENS_CSS.indexOf(`${selector} {`);
  const body = TOKENS_CSS.slice(TOKENS_CSS.indexOf('{', start) + 1, TOKENS_CSS.indexOf('\n}', start));
  return Object.fromEntries([...body.matchAll(/--stage-room-([a-z]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]!.trim()]));
}

const ROLES = Object.keys(ROOM_TOKENS) as RoomColorRole[];

// regression: the room's literal colour table (ROOM_PALETTES) is gone, so there is nothing left to keep in sync with
// tokens.css by value. What can still drift is the NAME map: a role with no `--stage-room-*` token in a theme would
// resolve to its fallback and paint wrong, so the test asserts every role has its token in both themes.
describe('room palette tokens', () => {
  it.each([['dark', ':root'], ['light', "html[data-theme='light']"]] as const)(
    'regression: every room role has a --stage-room-* token in the %s theme',
    (_theme, selector) => {
      const declared = roomTokens(selector);
      expect(Object.keys(declared).sort()).toEqual([...ROLES].sort());
      for (const role of ROLES) expect(declared[role]).toBeTruthy();
    },
  );

  it('regression: ROOM_TOKENS names the --stage-room-<role> token for each role', () => {
    for (const role of ROLES) expect(ROOM_TOKENS[role][0]).toBe(`--stage-room-${role}`);
  });

  it('composes the resolved colours with the theme lighting', () => {
    const colors = Object.fromEntries(ROLES.map((role) => [role, `rgb(${role.length}, 0, 0)`])) as Record<RoomColorRole, string>;
    expect(composeRoomPalette(colors, 'dark')).toMatchObject({ ...colors, bodyLightness: 62, ambient: 0.5, sun: 0.7 });
    expect(composeRoomPalette(colors, 'light')).toMatchObject({ ...colors, bodyLightness: 46 });
  });
});
