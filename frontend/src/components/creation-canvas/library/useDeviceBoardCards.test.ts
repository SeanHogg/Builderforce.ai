import { describe, expect, it } from 'vitest';
import type { ReadinessNode } from '@/lib/canvasPhaseReadiness';
import { writeCanvasPhase } from '@/lib/canvasPhases';
import { appStageOf } from './canvasAppFilter';
import { newestCanvasCards } from './CanvasCardList';
import { deviceBoardCards } from './useDeviceBoardCards';

const idea: ReadinessNode = { id: 'idea-1', data: { kind: 'idea', title: 'Dog walking for towers', stage: 'captured' } };
const app: ReadinessNode = { id: 'build-1', data: { kind: 'build', title: 'Local app', localAppKey: 'key-1', modality: 'designer' } };
const entry = (sessionId: string) => ({ sessionId, title: `Board ${sessionId}`, updatedAt: '2026-11-01T10:00:00Z' });

describe('Device boards — the stage a card shows', () => {
  it('is the stage someone chose for the board, else still being made', () => {
    expect(appStageOf('never-chosen-board')).toBe('make');
    writeCanvasPhase('run', 'chosen-board');
    expect(appStageOf('chosen-board')).toBe('run');
  });

  it('falls back to the board frontier when nothing was chosen and its objects are known', () => {
    expect(appStageOf('empty-board', [])).toBe('idea');
  });
});

describe('Device boards — which boards the device list shows', () => {
  it('regression: every held board is listed, app or not, each staged from its own objects', () => {
    const cards = deviceBoardCards(
      [entry('notes-only'), entry('running-app'), entry('unreadable')],
      new Map([['notes-only', [idea]], ['running-app', [idea, app]]]),
    );
    expect(cards.map((card) => [card.key, card.stage, card.availableOffline])).toEqual([
      ['notes-only', 'make'],
      ['running-app', 'run'],
      ['unreadable', 'make'],
    ].map(([key, stage]) => [key, stage, true]));
  });

  it('shows the newest first, at most twelve', () => {
    const cards = Array.from({ length: 14 }, (_, index) => ({
      key: `s${index}`, href: `/create/s${index}`, title: `App ${index}`, updatedAt: new Date(2026, 9, index + 1).toISOString(),
    }));
    const shown = newestCanvasCards(cards);
    expect(shown).toHaveLength(12);
    expect(shown[0]!.key).toBe('s13');
  });
});
