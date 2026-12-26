import { describe, expect, it } from 'vitest';
import { chromaScore, hslDistance, rgbToHex, rgbToHsl } from './brandColour.js';

describe('brand colour maths', () => {
  it('writes six lowercase hex digits, rounding and clamping each channel', () => {
    expect(rgbToHex(255, 0, 10)).toBe('#ff000a');
    expect(rgbToHex(300, -4, 15.6)).toBe('#ff0010');
  });

  it('reads the primaries, a hue below red, and a grey', () => {
    expect(rgbToHsl(255, 0, 0)).toEqual({ h: 0, s: 1, l: 0.5 });
    expect(rgbToHsl(0, 255, 0)).toEqual({ h: 120, s: 1, l: 0.5 });
    expect(rgbToHsl(0, 0, 255)).toEqual({ h: 240, s: 1, l: 0.5 });
    expect(rgbToHsl(255, 0, 255).h).toBe(300);
    expect(rgbToHsl(255, 255, 255)).toEqual({ h: 0, s: 0, l: 1 });
  });

  it('scores a saturated mid colour, and nothing for near-white or anything under the caller\'s dark cut', () => {
    expect(chromaScore({ h: 0, s: 1, l: 0.5 }, 0.05)).toBe(1);
    expect(chromaScore({ h: 0, s: 1, l: 0.96 }, 0.05)).toBe(0);
    expect(chromaScore({ h: 0, s: 1, l: 0.055 }, 0.05)).toBeGreaterThan(0);
    expect(chromaScore({ h: 0, s: 1, l: 0.055 }, 0.06)).toBe(0);
  });

  it('measures hue the short way round', () => {
    const at = (h: number) => ({ h, s: 1, l: 0.5 });
    expect(hslDistance(at(350), at(10))).toBeCloseTo(20 / 180);
    expect(hslDistance(at(40), at(40))).toBe(0);
  });
});
