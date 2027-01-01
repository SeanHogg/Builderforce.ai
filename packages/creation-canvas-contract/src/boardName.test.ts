import { expect, it } from 'vitest';
import { UNNAMED_SESSION, givenBoardName, replacesUnseenName } from './boardName.js';

it.each([
  ['a name given since, over none', 'Theirs', { title: 'Mine', titleWas: null }, true],
  ['a name given since, over another', 'Theirs', { title: 'Mine', titleWas: 'Old' }, true],
  ['the name it was made over', 'Old', { title: 'Mine', titleWas: ' Old ' }, false],
  ['the very name it gives', 'Mine', { title: 'Mine', titleWas: null }, false],
  ['no name', UNNAMED_SESSION, { title: 'Mine', titleWas: 'Old' }, false],
  ['a name, by a write that gives none', 'Theirs', { title: UNNAMED_SESSION, titleWas: null }, false],
  ['a name, by a client that does not say', 'Theirs', { title: 'Mine' }, false],
])('regression: a rename finds %s', (_case, current, rename, unseen) => {
  expect(replacesUnseenName(current, rename)).toBe(unseen);
});

it('a name somebody gave is that name, trimmed', () => {
  expect(givenBoardName('  Budget ')).toBe('Budget');
  // Only the very default is none: a name that merely contains it was given.
  expect(givenBoardName(`${UNNAMED_SESSION} 2`)).toBe(`${UNNAMED_SESSION} 2`);
});

it.each([undefined, null, 7, '', '   ', UNNAMED_SESSION, ` ${UNNAMED_SESSION} `, 'Untitled board', 'Unbenannte Sitzung', 'Sesión sin título', 'Session sans titre', '未命名会话'])(
  'regression: %j is the name of a session nobody named', (title) => {
    expect(givenBoardName(title)).toBeUndefined();
  });
