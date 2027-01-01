import { describe, expect, it } from 'vitest';
import { callPlaceOn, idsKey, idsOfKey, worldToolPlace } from './worldToolPlace';

describe('idsKey / idsOfKey', () => {
  it('round-trips a list of ids, and the same ids make the same key', () => {
    expect(idsOfKey(idsKey(['a', 'b c', 'd:e']))).toEqual(['a', 'b c', 'd:e']);
    expect(idsKey(['a', 'b'])).toBe(idsKey(['a', 'b'].slice()));
  });

  it('no ids is the empty key and back', () => {
    expect(idsKey([])).toBe('');
    expect(idsOfKey('')).toEqual([]);
  });
});

const one = { appNodeIds: ['n1'], terminal: true };
const two = { appNodeIds: ['n1', 'n2'], terminal: false };

describe('worldToolPlace', () => {
  it('regression: a build-file write stands at its build\'s kiosk', () => {
    expect(worldToolPlace('canvas_write_build_file', { path: 'src/app.ts' }, one)).toBe('object:n1');
    expect(worldToolPlace('canvas_read_build_file', { path: 'a', objectId: 'n2' }, two)).toBe('object:n2');
  });

  it('regression: a shell command stands at the Terminal kiosk', () => {
    expect(worldToolPlace('canvas_run_build_command', { command: 'npm test' }, one)).toBe('canvas:terminal');
  });

  it('a shell command with no Terminal kiosk stands at its build instead', () => {
    expect(worldToolPlace('canvas_run_build_command', { objectId: 'n1' }, two)).toBe('object:n1');
  });

  it('no place when the build cannot be told, the tool is not a build tool, or it provisions a new build', () => {
    expect(worldToolPlace('canvas_write_build_file', { path: 'a' }, two)).toBeUndefined();
    expect(worldToolPlace('canvas_write_build_file', { objectId: 'gone' }, one)).toBeUndefined();
    expect(worldToolPlace('read_file', { path: 'a' }, one)).toBeUndefined();
    expect(worldToolPlace('canvas_create_build', {}, one)).toBeUndefined();
  });

  it('regression: a canvas tool on a board card stands at that card (M:1174), not at the last kiosk', () => {
    const board = { ...one, objectIds: ['n1', 'prd'] };
    expect(worldToolPlace('canvas_update_object', { objectId: 'prd', fields: {} }, board)).toBe('object:prd');
    expect(worldToolPlace('canvas_read_object', { objectId: ' prd ' }, board)).toBe('object:prd');
    expect(worldToolPlace('canvas_convert_diagram', { sourceObjectId: 'prd' }, board)).toBe('object:prd');
    expect(worldToolPlace('canvas_connect_objects', { sourceId: 'prd', targetId: 'n1' }, board)).toBe('object:prd');
  });

  it('a canvas tool naming no object on the board, or a new one, has no place', () => {
    const board = { ...one, objectIds: ['prd'] };
    expect(worldToolPlace('canvas_update_object', { objectId: 'gone' }, board)).toBeUndefined();
    expect(worldToolPlace('canvas_add_object', { kind: 'note' }, board)).toBeUndefined();
    expect(worldToolPlace('canvas_update_object', { objectId: 'prd' }, one)).toBeUndefined();
  });

  it('regression: the editor\'s tools stand where the canvas\'s do: its shell at the Terminal, any tool at the board object it names', () => {
    const board = { ...one, objectIds: ['prd'] };
    expect(worldToolPlace('run_command', { command: 'npm test' }, board)).toBe('canvas:terminal');
    expect(worldToolPlace('run_command', {}, two)).toBeUndefined();
    expect(worldToolPlace('update_document', { objectId: 'prd' }, board)).toBe('object:prd');
  });

  it('regression: a call known only by the objects it names stands at the first one on the board', () => {
    const placeOf = callPlaceOn({ ...one, objectIds: ['prd'] });
    expect(placeOf('canvas_connect_objects', ['gone', 'prd'])).toBe('object:prd');
    expect(placeOf('canvas_update_object', ['gone'])).toBeUndefined();
    expect(placeOf('run_command', [])).toBe('canvas:terminal');
    expect(placeOf('read_file', [])).toBeUndefined();
  });

  it('arguments that are not an object pick as no objectId', () => {
    expect(worldToolPlace('canvas_edit_build_file', undefined, one)).toBe('object:n1');
    expect(worldToolPlace('canvas_edit_build_file', ['n2'], two)).toBeUndefined();
  });
});
