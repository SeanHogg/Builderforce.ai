import { describe, expect, it } from 'vitest';
import { REPORT_BUDGET_CHARS } from '@builderforce/diagnostics-report';
import { buildGuestSessionReport, guestSessionDiagnosticsSections } from './guestSessionDiagnostics';
import { buildProofJourneyDiagnosticsReport, proofJourneyDiagnosticsSections } from './proofJourneyDiagnostics';
import type { AdminGuestSession } from './adminApi';
import type { ProofJourney } from './builderforceApi';

/**
 * The JSON appendix is sized against the body that precedes it. The blank line between the last
 * section and the appendix is NOT part of that body, so the keep/compact boundary sits exactly
 * where it did before the sections moved to the one builder.
 */
const APPENDIX = '\n\n-- Raw payload (JSON) --';
const ctx = { capturedAt: '2026-08-12T11:20:00.000Z', uiVersion: '2026.8.12' };

const SESSION = {
  id: 'ms_1', visitorId: 'v1', guestChatCount: 1, guestChatTokens: 2, toolRuns: 0, landingPath: '/', referrer: null,
  converted: false, convertedUserId: null, convertedEmail: null, convertedAt: null,
  firstSeenAt: '2026-07-05T23:54:00.000Z', lastSeenAt: '2026-07-06T23:54:00.000Z', isPaid: false, promptCount: 0,
  firstPrompt: null, lastPrompt: null, lastPromptAt: null, lastSurface: null,
} as unknown as AdminGuestSession;

const JOURNEY = {
  sessionId: 's1', events: [], attempts: [],
  verdict: { firstReadAt: null, readCount: 0, latestRecommendations: [], attemptCount: 0, reachedGradedProof: false, stalledAt: null },
} as unknown as ProofJourney;

const headings = (lines: string[]): string[] => lines.filter((l) => l.startsWith('-- '));

describe('guest session report boundary', () => {
  it('regression: the section order is standing, acquisition, engagement, intent, prompt history, with no trailing blank', () => {
    const sections = guestSessionDiagnosticsSections({ session: SESSION, prompts: [] });
    expect(sections.map((s) => s.id)).toEqual(['guest-session']);
    expect(headings(sections[0]!.lines)).toEqual([
      '-- Standing --', '-- Acquisition --', '-- Engagement --', '-- Intent --', '-- Prompt history (0) --',
    ]);
    expect(sections[0]!.lines.at(-1)).not.toBe('');
  });

  // regression: the appendix stays whole when body + payload is exactly the budget, and compacts one character over
  it('regression: the appendix is kept at exactly the budget and compacted one character over', () => {
    const at = (pad: number): string => buildGuestSessionReport(
      { session: { ...SESSION, pad: 'x'.repeat(pad) } as unknown as AdminGuestSession, prompts: [] }, ctx);
    const base = at(0);
    const body = base.indexOf(APPENDIX);
    const baseFull = JSON.stringify({ session: { ...SESSION, pad: '' }, prompts: [] }, null, 2).length;
    const exact = REPORT_BUDGET_CHARS - body - baseFull;
    expect(at(exact)).not.toContain('(prompt history omitted');
    expect(at(exact + 1)).toContain('(prompt history omitted');
  });
});

describe('proof journey report boundary', () => {
  it('regression: the section order is verdict, recommendations, attempts, raw events, with no trailing blank', () => {
    const sections = proofJourneyDiagnosticsSections(JOURNEY);
    expect(sections.map((s) => s.id)).toEqual(['proof-journey']);
    expect(headings(sections[0]!.lines)).toEqual([
      '-- Verdict --', '-- Recommendations (most recent read, ★ = top pick) --', '-- Attempts (0) --', '-- Raw events (0) --',
    ]);
    expect(sections[0]!.lines.at(-1)).not.toBe('');
  });

  // regression: the appendix stays whole when body + payload is exactly the budget, and compacts one character over
  it('regression: the appendix is kept at exactly the budget and compacted one character over', () => {
    const at = (pad: number): string => buildProofJourneyDiagnosticsReport(
      { ...JOURNEY, verdict: { ...JOURNEY.verdict, pad: 'x'.repeat(pad) } } as unknown as ProofJourney, ctx);
    const body = at(0).indexOf(APPENDIX);
    const baseFull = JSON.stringify({ attempts: [], events: [], verdict: { ...JOURNEY.verdict, pad: '' } }, null, 2).length;
    const exact = REPORT_BUDGET_CHARS - body - baseFull;
    expect(at(exact)).not.toContain('(raw events omitted');
    expect(at(exact + 1)).toContain('(raw events omitted');
  });
});
