import { describe, expect, it } from 'vitest';
import * as index from './managerChatDiagnostics';
import { managerChatDiagnosticsSections } from './managerChatDiagnostics';

/** `managerChatDiagnostics.ts` is an index over `managerChatDiagnostics/`: the split changes nothing an importer can see. */
describe('manager chat report split into managerChatDiagnostics/', () => {
  // regression: the sections keep their order and headings after the split
  it('regression: the sections come in the same order, each opening with its heading', () => {
    const sections = managerChatDiagnosticsSections({ projectId: 4, handle: null, messages: [], trace: null });
    expect(sections.map((s) => s.id)).toEqual(['findings', 'who-answers', 'transcript', 'trace']);
    expect(sections.map((s) => s.lines[0]!.replace(/\d+/g, 'N'))).toEqual([
      '-- Findings (N) --', '-- Who answers --', '-- Transcript (N messages) --', '-- Tool trace (what the manager actually did) --',
    ]);
    expect(sections.every((s) => s.title === undefined)).toBe(true);
  });

  // regression: every public name the single file exported is still exported from the same path
  it('regression: keeps its public names', () => {
    expect(Object.keys(index).sort()).toEqual([
      'MESSAGE_WINDOW_HEAD', 'MESSAGE_WINDOW_TAIL', 'TRACE_WINDOW_HEAD', 'TRACE_WINDOW_TAIL',
      'buildManagerChatDiagnosticsReport', 'chatStepTrace', 'conversationTurns', 'looksLikeToolNarration',
      'managerChatDiagnosticsSections', 'managerChatFindings', 'narratedToolNaming', 'provenanceOf', 'summarizeTrace',
    ]);
  });
});
