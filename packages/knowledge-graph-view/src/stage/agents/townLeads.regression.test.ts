/** A lead that works on nothing stands beside the town it leads; whoever is at work, in a session or a person stands where they did. */
import { describe, expect, it, vi } from 'vitest';
import type { LayerAgent, WorldAgent } from '@builderforce/agent-world/stage';
import { townRows, type WorldTown } from '../../viewSpec/worldTowns';
import { personAgent } from '../../viewSpec/worldActivity';
import { townStands } from '../world/towns/townStands';
import { leadsWithoutWork, sendLeadsHome, townLeadSlots } from './townLeads';

const towns: readonly WorldTown[] = [{ id: 'make', name: 'Make', hue: 'areaMake', places: [{ id: 'team', name: 'Team', icon: 'person', open: vi.fn() }] }];
const stands = townStands(townRows(towns)), slots = townLeadSlots(stands, 2);
const lead: LayerAgent & { source: WorldAgent['source'] } = { id: 'cto-t12', role: 'CTO', source: 'roster' };

describe('the leads of the towns', () => {
    it('regression: each town has one spot, past its edge on the plaza’s side and facing the town', () => {
        const town = stands[0]!, [spot] = slots;
        expect(slots).toHaveLength(1);
        expect(spot!.look).toEqual({ x: town.x * 2, z: town.z * 2 });
        expect(Math.abs(spot!.x / 2 - town.x)).toBeGreaterThan(town.width / 2);
        expect(Math.abs(spot!.x)).toBeLessThan(Math.abs(town.x * 2) + 1e-9);
    });

    it('regression: a lead without work is sent there, and its own facts are not written to', () => {
        const [sent] = sendLeadsHome([lead], slots);
        expect(sent).toEqual({ ...lead, focus: slots[0]!.id });
        expect(lead.focus).toBeUndefined();
    });

    it.each([
        ['works on something', { focus: 'object:a' }],
        ['speaks in a chat', { chatId: 'chat:1' }],
        ['was started by another', { parentId: 'chat:1' }],
        ['is in a session', { source: 'workforce' as const }],
        ['is running', { state: 'executing' as const }],
        ['waits for a person', { waiting: true }],
    ])('regression: a lead that %s stays where it is', (_why, more) => {
        expect(leadsWithoutWork({ ...lead, ...more })).toBeUndefined();
    });

    it('regression: the area the workspace gave a lead says its town, whatever its id is', () => {
        expect(leadsWithoutWork({ ...lead, id: 'made-early', area: 'reach' })).toBe('reach');
    });

    it('sends nobody the host did not say is a lead without work, and nobody to a town that is not on show', () => {
        const others: LayerAgent[] = [
            { id: 'cto', role: 'an app\'s own' }, { ...lead, id: 'cfo-t12' }, { id: 'qa-tester-t12', role: 'QA' }, { id: 'chat-7', role: 'chat' }, personAgent({ id: 'cto-t12', title: 'CTO' }),
        ];
        expect(sendLeadsHome(others, slots)).toEqual(others);
        const all = [lead];
        expect(sendLeadsHome(all, [])).toBe(all);
    });
});
