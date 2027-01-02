// @vitest-environment jsdom
/** The lead of a town in the World: it is there by its town alone, once, and its plate opens what any agent's opens. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { WorldActivityState, WorldAgent } from '@builderforce/agent-world/stage';
import { AgentWorldSurface } from './AgentWorldSurface';
import type { WorldTown } from './worldTowns';

const LEAD = 'cto-t12';
const towns: readonly WorldTown[] = [{
    id: 'make', name: 'Make', hue: 'areaMake', places: [{ id: 'team', name: 'Team', icon: 'person', open: () => undefined }],
    lead: { id: LEAD, name: 'CTO', area: 'make', is: (ref) => ref === LEAD || ref === 'old-seat' },
}];
const agent = (id: string, extra: Partial<WorldAgent> = {}): WorldAgent =>
    ({ id, role: id, state: 'idle', lead: false, executive: false, runs: 0, tokens: 0, spentMc: 0, actions: 0, ...extra });

const world = (agents: readonly WorldAgent[] = []): WorldActivityState => ({ agents, asks: [] });
const surface = (worldState: WorldActivityState) => <AgentWorldSurface worldState={worldState} towns={towns} site={{ status: 'empty' }} />;
const plateOf = (id: string) => waitFor(() => {
    const plate = document.querySelector<HTMLButtonElement>(`[data-agent="${id}"] .aw-plate`);
    expect(plate).not.toBeNull();
    return plate!;
});
const agentsTab = () => screen.queryByTestId('agent-world-tab-agents')?.getAttribute('aria-selected');
const picked = () => [...document.querySelectorAll('.aw-rows [aria-pressed="true"]')].map((row) => row.textContent);

afterEach(() => { cleanup(); sessionStorage.clear(); localStorage.clear(); });

it('regression: pressing the plate of a town\'s lead opens the Agents tab on it', async () => {
    render(surface(world()));
    const plate = await plateOf(LEAD);
    expect(agentsTab()).not.toBe('true');
    fireEvent.click(plate);
    expect(agentsTab()).toBe('true');
    expect(picked()).toEqual(['CTO']);
});

it.each(['Enter', ' '])('regression: the plate is reached and pressed from the keyboard (%j)', async (key) => {
    render(surface(world()));
    const plate = await plateOf(LEAD);
    expect([plate.tagName, plate.disabled, plate.tabIndex]).toEqual(['BUTTON', false, 0]);
    plate.focus();
    expect(document.activeElement).toBe(plate);
    // The browser presses a focused button for these keys unless somebody takes the key first; jsdom leaves that press to the test.
    if (fireEvent.keyDown(plate, { key }) && fireEvent.keyUp(plate, { key })) fireEvent.click(plate, { detail: 0 });
    expect(agentsTab()).toBe('true');
    expect(picked()).toEqual(['CTO']);
});

it('regression: a lead that works here under an older id is in the World once', async () => {
    render(surface(world([agent('old-seat', { name: 'CTO', state: 'executing' })])));
    await plateOf('old-seat');
    expect([...document.querySelectorAll<HTMLElement>('[data-agent]')].map(({ dataset }) => dataset.agent)).toEqual(['old-seat']);
});
