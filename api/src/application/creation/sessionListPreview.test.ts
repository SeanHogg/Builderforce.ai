/** What an answer sends of a stored preview. */
import { describe, expect, it } from 'vitest';
import { tableDb } from '../../../test/tableDb';
import { listedSessions, readablePreview } from './sessionListPreview';

const READER = { tenantId: 7, segmentId: '99999999-9999-4999-8999-999999999999', userId: 'ann' };
const NOTE = { id: 'a', kind: 'note' }, PROJECT = { id: 'b', kind: 'project', resourceType: 'project', resourceId: '9' };
const PREVIEW = { objectCount: 2, marks: [['note', 0, 0, 200, 150]], markRefs: [['project', '9']], objects: [NOTE, PROJECT] };
const projectClosed = ({ resourceType }: { resourceType?: string | null }) => resourceType === 'project';

describe('readablePreview', () => {
  it('regression: has no marks, which the World\'s list has', () => {
    expect(readablePreview(PREVIEW, () => false)).toEqual({ objectCount: 2, objects: [NOTE, PROJECT] });
    for (const other of [null, undefined, 'x', { objectCount: 1 }]) expect(readablePreview(other, () => true)).toEqual(other);
  });

  it('regression: a viewer receives only what they may read', () => {
    expect(readablePreview(PREVIEW, projectClosed)).toEqual({ objectCount: 2, objects: [NOTE] });
    const { id: _id, ...nameless } = PROJECT;
    expect(readablePreview({ objects: [{ kind: 'note' }, nameless] }, projectClosed)).toEqual({ objects: [{ kind: 'note' }] });
  });
});

describe('listedSessions', () => {
  it('regression: in a list a viewer receives only what they may read, by one question for all sessions', async () => {
    const open = { ...PROJECT, resourceId: '1' }, { db, asked } = tableDb({ projects: [{ id: 1 }] });
    const rows = [{ id: 's', preview: PREVIEW }, { id: 't', preview: { objects: [open] } }, { id: 'u', preview: { objects: [NOTE] } }, { id: 'v', preview: null }];
    expect(await listedSessions(db, rows, READER)).toEqual([
      { id: 's', preview: { objectCount: 2, objects: [NOTE] } }, { id: 't', preview: { objects: [open] } },
      { id: 'u', preview: { objects: [NOTE] } }, { id: 'v', preview: null },
    ]);
    expect(asked).toEqual(['projects']);
  });

  it('regression: a preview is judged by what it says itself, whatever its board holds by now', async () => {
    const { db, asked } = tableDb({ creation_session_objects: [] });
    expect(await listedSessions(db, [{ id: 's', preview: PREVIEW }], READER)).toEqual([{ id: 's', preview: { objectCount: 2, objects: [NOTE] } }]);
    expect(asked).not.toContain('creation_session_objects');
  });

  it('regression: in a search a viewer receives only what they may read, also of what it was found by', async () => {
    const { db, asked } = tableDb({ creation_session_objects: [NOTE, PROJECT] });
    expect(await listedSessions(db, [{ id: 's', preview: null, matchingObjectId: 'b' }, { id: 't', preview: PREVIEW, matchingObjectId: 'a' }], READER)).toEqual([
      { id: 's', preview: null, matchingObjectId: null }, { id: 't', preview: { objectCount: 2, objects: [NOTE] }, matchingObjectId: 'a' },
    ]);
    expect(asked.sort()).toEqual(['creation_session_objects', 'projects']);
  });

  it('asks nothing where no session names an object that stands for a resource', async () => {
    const { db, asked } = tableDb({});
    await listedSessions(db, [{ id: 'u', preview: { objects: [NOTE] }, matchingObjectId: null }], READER);
    await listedSessions(db, [], READER);
    expect(asked).toEqual([]);
  });
});
