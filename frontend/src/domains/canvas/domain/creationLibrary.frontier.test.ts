import { describe, expect, it } from 'vitest';
import type { CreationSessionSummary } from '@/lib/builderforceApi';
import { creationLibraryItems, type CreationLibraryInput } from './creationLibrary';

const session = (preview: unknown): CreationSessionSummary => ({
  id: 's1',
  title: 'Launch plan',
  description: null,
  status: 'active',
  preview: preview as CreationSessionSummary['preview'],
  revision: 1,
  lastActivityAt: '2026-09-05T10:00:00.000Z',
  createdAt: '2026-09-01T10:00:00.000Z',
  role: 'owner',
});

const input = (sessions: CreationSessionSummary[]): CreationLibraryInput => ({
  sessions, builds: [], workflows: [], chats: [], projects: [], agents: [], includeRecords: false,
  describe: { build: () => '', workflow: () => '', chat: () => '', project: () => '', agent: () => '' },
  icons: { build: () => '', workflow: '', chat: '', project: '', agent: '' },
});

const frontierOf = (preview: unknown) => creationLibraryItems(input([session(preview)]))[0]!.frontier;

describe('a session row reads its reported frontier through the CanvasPhase guard', () => {
  it('regression: a known stage is carried', () => {
    expect(frontierOf({ objectCount: 0, kinds: [], objects: [], frontier: 'run' })).toBe('run');
  });

  it('regression: an unknown value from the server is dropped, never trusted', () => {
    expect(frontierOf({ objectCount: 0, kinds: [], objects: [], frontier: 'launch-party' })).toBeUndefined();
    expect(frontierOf({ objectCount: 0, kinds: [], objects: [], frontier: { stage: 'run' } })).toBeUndefined();
  });

  it('regression: a row with no frontier carries none', () => {
    expect(frontierOf({ objectCount: 0, kinds: [], objects: [] })).toBeUndefined();
  });
});
