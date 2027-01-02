// @vitest-environment jsdom
/** regression: an object somebody put on the ground stands there as its model, so the board draws no flat card of it too. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ThemeColors } from '../../../scene/themeTokens';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { WorldLayerProps } from '../worldLayers';
import { WorkspaceSiteContext } from '../hq/siteContext';
import { BoardLayer } from './BoardLayer';

vi.mock('./BoardPad', () => ({ BoardPad: () => null }));
vi.mock('./BoardCard', () => ({ CARD_PLANE: ['plane', 1, 1], BoardCard: ({ title }: { title: string }) => <i data-testid="card">{title}</i> }));

const colors = new Proxy({}, { get: () => '#102030' }) as ThemeColors;
const card = (id: string, object?: AgentWorldRow['object']): AgentWorldRow => ({ id, title: id, landmark: 'card', ...(object && { object }) });

afterEach(cleanup);

it('regression: only the cards nobody placed lie on the board', () => {
    const places = [card('loose'), card('placed', { x: 5, z: 5, width: 4, depth: 3 })];
    render(<WorkspaceSiteContext.Provider value={{ places, openPlace: vi.fn(), pickPlace: vi.fn() }}>
        <BoardLayer {...({ colors, world: null } as unknown as WorldLayerProps)} />
    </WorkspaceSiteContext.Provider>);
    expect(screen.getAllByTestId('card').map((el) => el.textContent)).toEqual(['loose']);
});
