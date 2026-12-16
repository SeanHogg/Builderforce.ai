import { describe, expect, it } from 'vitest';
import { designKeyAction } from './designKeys';
import { designKeyAction as fromPure } from '../room/pure';

describe('designKeyAction', () => {
    it('regression: R turns right, Shift+R left, Delete and Backspace remove, anything else is not a design key', () => {
        expect(designKeyAction('r', false)).toBe('turnRight');
        expect(designKeyAction('R', true)).toBe('turnLeft');
        expect(designKeyAction('Delete', false)).toBe('remove');
        expect(designKeyAction('Backspace', false)).toBe('remove');
        expect(designKeyAction('x', false)).toBeNull();
    });

    it('regression: the physical R key turns on a layout where it types another letter (the Room designer\'s event.code rule)', () => {
        expect(designKeyAction('к', false, 'KeyR')).toBe('turnRight');
        expect(designKeyAction('К', true, 'KeyR')).toBe('turnLeft');
        expect(designKeyAction('x', false, 'KeyX')).toBeNull();
    });

    it('regression: the pure entry hands out the same one function', () => {
        expect(fromPure).toBe(designKeyAction);
    });
});
