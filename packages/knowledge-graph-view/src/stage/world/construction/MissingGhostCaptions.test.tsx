// @vitest-environment jsdom
/** The missing fundamentals' captions: the ghost's name and an Add? button whose name is its visible words, sending the ask. */
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../../labels';
import type { AskedGhosts } from '../../../surface/askedGhosts';
import { capabilityLots } from './capabilityLots';
import { MissingGhostCaptions } from './MissingGhostCaptions';

// The world's site labels sit in drei's Html (a canvas overlay); outside a canvas it is its children.
vi.mock('@react-three/drei', () => ({ Html: ({ children }: { children: ReactNode }) => <>{children}</> }));

const lots = capabilityLots({ buildings: [] }, [{ id: 'health' }, { id: 'rate' }]);
const asked = (onAdd?: (ask: string) => void): AskedGhosts => ({
    ghosts: [
        { id: 'health', label: 'Health check', ask: 'Add a health check? In api/server.ts', target: 'src:r::api/server.ts', file: 'api/server.ts' },
        { id: 'rate', label: 'Rate limiting', ask: 'Add rate limiting?' },
    ],
    addLabel: L.surface.scene.missingAdd, addAria: L.surface.scene.missingAddAria, onAdd,
});

describe('MissingGhostCaptions', () => {
    it('names each ghost over its lot, with its target file as the tooltip', () => {
        render(<MissingGhostCaptions lots={lots} asked={asked(vi.fn())} />);
        expect(screen.getByText('Health check').getAttribute('title')).toBe('api/server.ts');
        expect(screen.getByText('Rate limiting')).toBeTruthy();
    });

    it('regression: the Add? button\'s accessible name contains its visible words (label in name), and the ask is its tooltip', () => {
        render(<MissingGhostCaptions lots={lots} asked={asked(vi.fn())} />);
        const add = screen.getByRole('button', { name: 'Health check: Add?' });
        expect(add.textContent).toBe('Add?');
        expect(add.getAttribute('title')).toBe('Add a health check? In api/server.ts');
    });

    it('Add? sends the ghost\'s ask to an agent (the compose seam)', () => {
        const onAdd = vi.fn();
        render(<MissingGhostCaptions lots={lots} asked={asked(onAdd)} />);
        fireEvent.click(screen.getByRole('button', { name: 'Rate limiting: Add?' }));
        expect(onAdd).toHaveBeenCalledWith('Add rate limiting?');
    });

    it('shows no button without a compose seam', () => {
        render(<MissingGhostCaptions lots={lots} asked={asked()} />);
        expect(screen.queryByRole('button')).toBeNull();
    });
});
