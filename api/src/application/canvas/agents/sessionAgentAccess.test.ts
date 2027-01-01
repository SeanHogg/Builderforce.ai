import { describe, expect, it } from 'vitest';
import { CANVAS_AGENT_TOOLS } from '@builderforce/creation-canvas-contract';
import { DEFAULT_SESSION_AGENT_ACCESS, MUTATING_CANVAS_TOOL_KEYS, accessLevelFor, parseSessionAgentAccess, stricterAccess } from './sessionAgentAccess';

const CARD = 'aaaaaaaa-0000-4000-8000-000000000001';
const OTHER = 'aaaaaaaa-0000-4000-8000-000000000002';
const stored = { objects: { [CARD]: 'edit' }, default: 'read', askFirst: ['canvas.objects.delete'], acceptance: [{ id: 'a1', text: 'The budget adds up' }] };

describe('parseSessionAgentAccess', () => {
  it('reads a whole stored access, and the default one', () => {
    expect(parseSessionAgentAccess(stored)).toEqual(stored);
    expect(parseSessionAgentAccess(DEFAULT_SESSION_AGENT_ACCESS)).toEqual(DEFAULT_SESSION_AGENT_ACCESS);
  });

  it('regression: reads `none` on a named object, which hides that object and no other', () => {
    const hidden = { ...stored, objects: { [CARD]: 'none' } };
    expect(parseSessionAgentAccess(hidden)).toEqual(hidden);
    expect(accessLevelFor(parseSessionAgentAccess(hidden)!, CARD)).toBe('none');
    expect(accessLevelFor(parseSessionAgentAccess(hidden)!, OTHER)).toBe('read');
  });

  it.each([
    ['nothing', null],
    ['a string', JSON.stringify(stored)],
    ['an array', [stored]],
    ['an unknown object level', { ...stored, objects: { [CARD]: 'owner' } }],
    ['an unknown default', { ...stored, default: 'write' }],
    ['a missing default', { objects: {}, askFirst: [], acceptance: [] }],
    ['a missing askFirst', { objects: {}, default: 'edit', acceptance: [] }],
    ['an unknown tool to ask first', { ...stored, askFirst: ['canvas.objects.explode'] }],
    ['a read tool to ask first', { ...stored, askFirst: ['canvas.board.read'] }],
    ['an extra field', { ...stored, admin: true }],
    ['an object key that is not an id', { ...stored, objects: { '*': 'edit' } }],
    ['an object id no stored row can match', { ...stored, objects: { [CARD.toUpperCase()]: 'read' } }],
    ['a repeated criterion id', { ...stored, acceptance: [{ id: 'a', text: 'x' }, { id: 'a', text: 'y' }] }],
  ])('fails closed on %s: the whole access is refused, no part of it is used', (_what, raw) => {
    expect(parseSessionAgentAccess(raw)).toBeNull();
  });
});

describe('accessLevelFor', () => {
  it('answers a named object by its own level and every other by the default', () => {
    const access = parseSessionAgentAccess(stored)!;
    expect(accessLevelFor(access, CARD)).toBe('edit');
    expect(accessLevelFor(access, CARD.toUpperCase())).toBe('edit');
    expect(accessLevelFor(access, OTHER)).toBe('read');
    expect(accessLevelFor(access, 'constructor')).toBe('read');
  });
});

describe('stricterAccess', () => {
  const access = (over: object) => ({ objects: {}, default: 'edit', askFirst: [], acceptance: [], ...over });

  it('regression: keeps the lower level of every object and of the default, and every tool either one asks about', () => {
    const one = access({ objects: { [CARD]: 'none' }, askFirst: ['canvas.objects.delete'] });
    const two = access({ objects: { [CARD]: 'edit', [OTHER]: 'ask' }, default: 'read', askFirst: ['canvas.objects.add'], acceptance: [{ id: 'a', text: 'Done' }] });
    const both = { objects: { [CARD]: 'none', [OTHER]: 'ask' }, default: 'read', askFirst: ['canvas.objects.delete', 'canvas.objects.add'], acceptance: [{ id: 'a', text: 'Done' }] };
    expect(stricterAccess(one, two)).toEqual(both);
    expect(stricterAccess(two, one)).toMatchObject({ objects: both.objects, default: 'read' });
  });

  it('regression: an object only one of them names is held to the default of the other', () => {
    expect(stricterAccess(access({ objects: { [CARD]: 'edit' } }), access({ default: 'none' }))).toMatchObject({ objects: { [CARD]: 'none' }, default: 'none' });
  });

  it('regression: grants nothing when either cannot be read', () => {
    expect(stricterAccess(stored, { ...stored, default: 'write' })).toBeNull();
    expect(stricterAccess(null, stored)).toBeNull();
  });
});

it('the tools a person can be asked about are exactly the catalog\'s writing tools', () => {
  expect(MUTATING_CANVAS_TOOL_KEYS).toEqual(CANVAS_AGENT_TOOLS.filter((tool) => tool.mutates).map((tool) => tool.key));
});
