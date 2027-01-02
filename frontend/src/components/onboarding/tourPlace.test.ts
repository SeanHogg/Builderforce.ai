import { describe, expect, it } from 'vitest';
import { CARD_ROOM, tourAnchor } from './tourPlace';

const HOST = { left: 64, right: 1280, top: 52, bottom: 800 };
const CARD = { width: 360, height: 180 };
const CORNER = { left: 80, bottom: 16 };

describe('where a tour card stands', () => {
  it('is the corner of its host with nothing to keep clear of', () => {
    expect(tourAnchor(HOST, CARD, 800, null)).toEqual(CORNER);
  });

  it('regression: is above the prompt where the corner would put it over the prompt', () => {
    const prompt = { left: 322, right: 1022, top: 670, bottom: 790 };
    const { left, bottom } = tourAnchor(HOST, CARD, 800, prompt);
    expect(left).toBe(80);
    expect(800 - bottom).toBeLessThan(prompt.top);
  });

  it.each([
    ['beside it', { left: 500, right: 1100, top: 670, bottom: 790 }],
    ['dragged up, above it', { left: 100, right: 800, top: 300, bottom: 420 }],
  ])('stays in the corner when the prompt is %s', (_where, prompt) => {
    expect(tourAnchor(HOST, CARD, 800, prompt)).toEqual(CORNER);
  });

  it('regression: is above the prompt across the bottom of a phone, also where the card then has to scroll', () => {
    const phone = { left: 0, right: 390, top: 52, bottom: 380 };
    const prompt = { left: 0, right: 390, top: 240, bottom: 380 };
    const { left, bottom } = tourAnchor(phone, { width: 358, height: 260 }, 440, prompt);
    expect(left).toBe(16);
    expect(440 - bottom).toBe(prompt.top - 16);
  });

  it('regression: is above every control it would lie over, in whatever order they are given', () => {
    const prompt = { left: 322, right: 1022, top: 670, bottom: 790 };
    const bar = { left: 200, right: 1100, top: 610, bottom: 654 };
    for (const controls of [[prompt, bar], [bar, prompt]]) {
      expect(800 - tourAnchor(HOST, CARD, 800, ...controls).bottom).toBe(bar.top - 16);
    }
  });

  it('regression: is above a bar that the prompt is beside', () => {
    const prompt = { left: 500, right: 1100, top: 670, bottom: 790 };
    const bar = { left: 90, right: 1200, top: 610, bottom: 654 };
    expect(800 - tourAnchor(HOST, CARD, 800, prompt, bar).bottom).toBe(bar.top - 16);
  });

  it('keeps room to read it where there is next to none above the prompt', () => {
    const { bottom } = tourAnchor({ ...HOST, bottom: 300 }, CARD, 300, { left: 100, right: 800, top: 60, bottom: 290 });
    expect(300 - bottom - 16).toBe(CARD_ROOM);
  });
});
