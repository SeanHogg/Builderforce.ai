import { describe, expect, it } from 'vitest';
import { AGENT_WORLD_COPY_EN } from './agentWorldCopy';
import { MODE_BUTTONS, WORLD_MODES } from './worldMode';

describe('the world mode registry', () => {
    it('has one button per mode', () => {
        expect(MODE_BUTTONS.map(b => b.id)).toEqual([...WORLD_MODES]);
    });
    it('resolves every label and hint key to copy', () => {
        for (const b of MODE_BUTTONS) {
            expect(AGENT_WORLD_COPY_EN[b.labelKey], b.labelKey).toBeTruthy();
            expect(AGENT_WORLD_COPY_EN[b.hintKey], b.hintKey).toBeTruthy();
        }
    });
});
