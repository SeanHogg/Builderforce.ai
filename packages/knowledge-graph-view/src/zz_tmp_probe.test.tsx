import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { KnowledgeGraphView } from './KnowledgeGraphView';
import { fixtureSource, codeFixture } from './testing';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from './labels';

vi.mock('./scene/GraphScene', () => ({ default: () => null }));

describe('tmp', () => {
    it('probe', async () => {
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, top: 0, left: 0, right: 1280, bottom: 720, width: 1280, height: 720, toJSON: () => ({}) });
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({})) as never);
        vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }));
        const { container } = render(<KnowledgeGraphView source={fixtureSource([codeFixture()])} />);
        await new Promise((r) => setTimeout(r, 3000));
        const groups = [...container.querySelectorAll('[role="radiogroup"],[role="group"]')].map((g) => `${g.getAttribute('role')}:${g.getAttribute('aria-label')}`);
        console.log('GROUPS', JSON.stringify(groups), 'want', L.viewModesLabel, 'segs', [...container.querySelectorAll('[data-seg]')].map((s) => s.getAttribute('data-seg')).join(','), 'text', container.textContent?.slice(0, 300));
        expect(true).toBe(true);
    }, 30000);
});
