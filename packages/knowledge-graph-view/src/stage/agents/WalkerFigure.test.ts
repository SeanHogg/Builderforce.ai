import { describe, expect, it } from 'vitest';
import { walkerYaw } from './WalkerFigure';

describe('the walker figure', () => {
    it('faces the rig heading, given in degrees', () => {
        expect(walkerYaw(0)).toBe(0);
        expect(walkerYaw(180)).toBeCloseTo(Math.PI);
        expect(walkerYaw(-90)).toBeCloseTo(-Math.PI / 2);
    });
});
