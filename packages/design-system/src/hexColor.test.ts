import { describe, expect, it } from 'vitest';
import { hexColor } from './tokens';

describe('hexColor', () => {
  it('regression: turns the token reader\'s rgb() into the #rrggbb a colour input takes', () => {
    expect(hexColor('rgb(91, 123, 181)')).toBe('#5b7bb5');
    expect(hexColor('rgb(0, 5, 255)')).toBe('#0005ff');
    expect(hexColor('rgba(1, 2, 3, 0.5)')).toBe('#010203');
    expect(hexColor('rgb(1 2 3 / 50%)')).toBe('#010203');
  });

  it('passes a hex colour through, spelled out in full', () => {
    expect(hexColor(' #A87B51 ')).toBe('#a87b51');
    expect(hexColor('#fA0')).toBe('#ffaa00');
  });

  it('is the input\'s own default for an absent or unreadable colour', () => {
    expect(hexColor(undefined)).toBe('#000000');
    expect(hexColor('')).toBe('#000000');
    expect(hexColor('currentColor')).toBe('#000000');
  });
});
