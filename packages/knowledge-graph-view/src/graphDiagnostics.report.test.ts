import { describe, expect, it } from 'vitest';
import { graphDiagnostics, type GraphDiagnosticsInput } from './graphDiagnostics';
import { reviewDiagnosticsText } from './reviewDiagnostics';
import { codeFixture } from './testing';
import type { ReviewState } from './useReviewRun';

const g = codeFixture();
const base = (extra: Partial<GraphDiagnosticsInput> = {}): GraphDiagnosticsInput => ({
    status: 'ready', rootId: 'code', graph: g, drawn: { nodes: g.nodes.length, edges: g.edges.length }, showAll: false,
    webgl: false, reducedMotion: true, mode: 'graph', width: 800, compact: false, lens: 'structure',
    review: { status: 'idle' }, time: '2026-11-03T00:00:00.000Z', ...extra,
});

/** The graph diagnostics render through the ONE shared builder; the tab's groups must stay exactly the provider's sections. */
describe('graphDiagnostics rendered by the shared diagnostics builder', () => {
    // regression: the title and the time stamp are part of the text but never become groups of the Diagnostics tab
    it('regression: the title and the closing stamp are in the text and are not groups of the tab', () => {
        const d = graphDiagnostics(base());
        expect(d.sections.map((s) => s.id)).toEqual(['graph', 'review']);
        expect(d.text.split('\n')[0]).toBe('Knowledge graph diagnostics');
        expect(d.text.endsWith('time: 2026-11-03T00:00:00.000Z')).toBe(true);
    });

    // regression: a failed review still appends its report block after the time stamp, set apart by a blank line
    it('regression: a failed review appends its paste-able block after the time stamp', () => {
        const failed: ReviewState = { status: 'error', message: 'boom', at: '2026-11-03T00:00:00.000Z' };
        const d = graphDiagnostics(base({ review: failed }));
        expect(d.text.endsWith(`time: 2026-11-03T00:00:00.000Z\n\n${reviewDiagnosticsText(failed)}`)).toBe(true);
    });
});
