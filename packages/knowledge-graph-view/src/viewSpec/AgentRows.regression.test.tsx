// @vitest-environment jsdom
/** regression: the Agents tab showed an agent as a letter box with a short name; it has the face, the colour, the name and the role line of the World and the town card. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { AreaLead, WorldAgent } from '@builderforce/agent-world/stage';
import { baseDeclarations, cssRules } from '../testCss';
import { AgentRows } from './AgentRows';

const agent = (own: Partial<WorldAgent> & { id: string }): WorldAgent => ({
    role: own.id, lead: false, executive: false, state: 'idle', colorIndex: 0, runs: 0, tokens: 0, spentMc: 0, actions: 0, ...own,
} as WorldAgent);
const lead = { id: 'builtin:ceo', name: 'John', area: 'hq', duty: 'Leads the company', is: (ref: string) => ref === 'builtin:ceo' } as unknown as AreaLead;

it('regression: each agent has its face, its name, and under it what it does here', () => {
    const onSelect = vi.fn();
    const { container } = render(<AgentRows leads={[lead]} selected={undefined} onSelect={onSelect}
        agents={[agent({ id: 'builtin:ceo', name: 'John', role: 'CEO' }), agent({ id: 'run-1', agentRef: 'builtin:ceo', name: 'John', role: 'John' }), agent({ id: 'x', name: 'Ada', role: 'Designer' }), agent({ id: 'y', role: 'Writer' })]} />);
    expect(container.querySelectorAll('[data-agent-head]')).toHaveLength(4);
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual(['JohnLeads the company', 'JohnLeads the company', 'AdaDesigner', 'Writer']);
    fireEvent.click(screen.getByRole('button', { name: 'Ada' }));
    expect(onSelect).toHaveBeenCalledWith('x');
});

const read = (file: string) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), file), 'utf8');

it('regression: in Look / Walk / Design only the chosen one has its word', () => {
    const worded = cssRules(read('worldHud.css')).flatMap(({ selectors, body }) => (body.includes('clip-path:none') ? selectors.filter((one) => one.includes('.aw-modes')) : []));
    expect(worded.length).toBeGreaterThan(0);
    for (const selector of worded) expect(selector).toContain("[data-selected='true']");
});

it('regression: the panel\'s tabs are swiped with no scrollbar drawn', () => {
    const css = read('agentWorldSurface.css');
    expect(baseDeclarations(css, '.aw-drawer__head .aw-tabs')).toContain('scrollbar-width:none');
    expect(baseDeclarations(css, '.aw-drawer__head .aw-tabs::-webkit-scrollbar')).toContain('display:none');
});

it('regression: what stands at the foot of the stage stands over the host\'s own bars', () => {
    expect(baseDeclarations(read('siteSign.css'), '.aw-stage > .aw-sign[data-guidance]')).toContain('bottom:calc(var(--aw-foot,0px) + 12px)');
    expect(baseDeclarations(read('worldHud.css'), '.aw-toast')).toContain('bottom:calc(var(--aw-foot,0px) + 16px)');
});
