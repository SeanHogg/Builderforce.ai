import { describe, expect, it } from 'vitest';
import { DIAGRAM_FAMILIES } from '../surface/diagrams/families';
import { DIAGRAM_ICONS } from './diagramIcons';

describe('the Views menu\'s diagram icons', () => {
    it('regression: every diagram has an icon, and no two of one family share one', () => {
        for (const family of DIAGRAM_FAMILIES) {
            const icons = family.items.map(([id]) => DIAGRAM_ICONS[id]);
            expect(icons.every(Boolean), family.id).toBe(true);
            expect(new Set(icons).size, family.id).toBe(icons.length);
        }
    });
});
