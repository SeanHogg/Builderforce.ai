import { describe, expect, it } from 'vitest';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';

/** What the World says on its own chrome. The board went away: it is a session, or the World (docs/specs/agent-world-systems.md §2). */
const KEYS = [
  'agentWorldShell.board',
  'agentWorldShell.stageIdeaDesc',
  'team.chipJoin',
  'brain.modes.chat.hint',
  'creationCanvas.floatPrompt',
  'creationCanvas.promptPlacement.float',
  'creationCanvas.workspaceViews.topBar.label',
  'creationCanvas.workspaceViews.topBar.shareTitle',
  'creationCanvas.surface.knowledge.noProjectBody',
  'creationCanvas.surface.sessions.noAppBody',
  'creationCanvas.canvasGesturePanActive',
  'creationCanvas.teammateSeated',
  'creationCanvas.teammateAlreadySeated',
  'creationCanvas.walkthrough.action',
  'creationCanvas.phaseGate.make.body',
  'creationCanvas.phaseGate.measure.body',
  'creationCanvas.runCanvasTitle',
  'creationCanvas.blankCanvasTagline',
  'creationCanvas.sharedInviteHint',
  'creationCanvas.sharedJoinBlurb',
  'creationCanvas.composerIntent.agentChoice.teammateOnBoard.label',
  'creationCanvas.composerIntent.agentChoice.teammateOnBoard.title',
];
const BOARD: [string, unknown, RegExp][] = [
  ['en', en, /\bboard\b/i], ['de', de, /\bboard/i], ['es', es, /tablero/i], ['fr', fr, /tableau/i], ['zh', zh, /看板|画板/],
];

const textAt = (catalog: unknown, key: string): unknown => key.split('.').reduce<unknown>((at, part) => (at as Record<string, unknown> | undefined)?.[part], catalog);

describe('regression: the World still spoke of a board', () => {
  it.each(BOARD)('regression: %s names the session or the World', (_language, catalog, board) => {
    for (const key of KEYS) {
      const text = textAt(catalog, key);
      expect(typeof text, key).toBe('string');
      expect(text, key).not.toMatch(board);
    }
  });
});
