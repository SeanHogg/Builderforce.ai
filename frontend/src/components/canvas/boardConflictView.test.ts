import { describe, expect, it } from 'vitest';
import type { LocalRecord, SyncConflict } from '@builderforce/local-first';
import { clipValue, conflictTitle, diffConflict, DIFF_VALUE_MAX, originOf, reasonKeyOf, whenOf } from './boardConflictView';

const AT = '2026-12-08T10:00:00.000Z';

const row = (payload: unknown, extra: Partial<LocalRecord> = {}): LocalRecord => ({
  id: 'o1', entityType: 'canvas-object', schemaVersion: 1, version: 1, destination: { kind: 'unbound' },
  occurredAt: AT, updatedAt: AT, payload, ...extra,
});
const tabWrite = { deviceId: 'd', source: 'local', tabId: 't2' } as const;
const serverWrite = { deviceId: 'server', source: 'imported' } as const;

describe('reasonKeyOf', () => {
  it('maps each real cause to its own sentence', () => {
    expect(reasonKeyOf({ reason: 'concurrent_tab_edit', remote: row({}, { provenance: tabWrite }) })).toBe('reasonTab');
    expect(reasonKeyOf({ reason: 'same_object_edited', remote: row({}) })).toBe('reasonDevice');
    expect(reasonKeyOf({ reason: 'edit_vs_remote_delete', remote: row({}) })).toBe('reasonDeleted');
  });
  it('reads a tab conflict whose other value came from a server read-in as a collaborator\'s edit', () => {
    expect(reasonKeyOf({ reason: 'concurrent_tab_edit', remote: row({}, { provenance: serverWrite }) })).toBe('reasonDevice');
  });
});

describe('conflictTitle', () => {
  it('uses the object\'s own title', () => {
    expect(conflictTitle({ local: row({ kind: 'sticky', content: { title: ' Plan ' } }) }, 'Item')).toBe('Plan');
  });
  it('never uses the Brain hub\'s internal title: it falls back to the kind label', () => {
    expect(conflictTitle({ local: row({ kind: 'chat', content: { title: 'Brain' } }) }, 'Item')).toBe('Chat');
  });
  it('falls back to the kind label when there is no title, and to the generic word without a kind', () => {
    expect(conflictTitle({ local: row({ kind: 'sticky', content: {} }) }, 'Item')).toBe('Sticky note');
    expect(conflictTitle({ local: row({}) }, 'Item')).toBe('Item');
  });
});

describe('originOf / whenOf', () => {
  it('names another tab, another device, or a collaborator (never "the server")', () => {
    expect(originOf({ reason: 'concurrent_tab_edit', remote: row({}, { provenance: tabWrite }) })).toEqual({ kind: 'originTab' });
    expect(originOf({ reason: 'same_object_edited', remote: row({}, { provenance: { deviceId: 'phone', source: 'local' } }) })).toEqual({ kind: 'originDevice' });
    expect(originOf({ reason: 'same_object_edited', remote: row({}, { provenance: serverWrite }) })).toEqual({ kind: 'originCollaborator' });
    expect(originOf({ reason: 'same_object_edited', remote: row({}, { provenance: { ...serverWrite, actorId: 'u7' } }) })).toEqual({ kind: 'originCollaborator', actorId: 'u7' });
    expect(originOf({ reason: 'edit_vs_remote_delete', remote: row({}) })).toEqual({ kind: 'originCollaborator' });
  });
  it('dates the other value by the remote record\'s own time', () => {
    expect(whenOf({ remote: row({}, { updatedAt: '2026-12-08T09:00:00.000Z' }) })).toBe('2026-12-08T09:00:00.000Z');
  });
});

describe('diffConflict', () => {
  const conflict = (mine: unknown, theirs: unknown, remote: Partial<LocalRecord> = {}): Pick<SyncConflict, 'local' | 'remote'> => ({ local: row(mine), remote: row(theirs, remote) });

  it('lists only the fields that differ, under localized label keys, as Yours against Theirs', () => {
    const diff = diffConflict(conflict(
      { boardId: 'b', kind: 'sticky', canvasData: { x: 1, y: 2 }, content: { title: 'Mine', color: 'red' } },
      { boardId: 'b', kind: 'sticky', canvasData: { x: 1, y: 9 }, content: { title: 'Theirs', color: 'red' } },
    ));
    expect(diff).toEqual([
      { field: 'position', mine: '2', theirs: '9' },
      { field: 'title', mine: 'Mine', theirs: 'Theirs' },
    ]);
  });

  it('shows no raw payload key: unknown fields all sit under one "other" row', () => {
    const diff = diffConflict(conflict({ content: { zzInternal: 1, qqFlag: true } }, { content: { zzInternal: 2, qqFlag: false } }));
    expect(diff).toEqual([{ field: 'other', mine: '1 · true', theirs: '2 · false' }]);
  });

  it('truncates long values', () => {
    const [field] = diffConflict(conflict({ content: { body: 'y'.repeat(500) } }, { content: { body: 'z' } }));
    expect(field!.field).toBe('body');
    expect(field!.mine).toHaveLength(DIFF_VALUE_MAX);
    expect(field!.mine.endsWith('…')).toBe(true);
    expect(clipValue('short')).toBe('short');
  });

  it('never lists the Brain object\'s live-turn mirror: it is not board content', () => {
    expect(diffConflict(conflict(
      { kind: 'chat', content: { title: 'Brain', trace: [1], brainRunning: true } },
      { kind: 'chat', content: { title: 'Brain', trace: [1, 2], brainRunning: false } },
    ))).toEqual([]);
  });

  it('has no fields for a deletion', () => {
    expect(diffConflict(conflict({ content: { title: 'A' } }, { content: { title: 'B' } }, { deletedAt: AT }))).toEqual([]);
  });
});
