import { describe, expect, it } from 'vitest';
import { PALETTE_SIZE, TONE_ORDER } from '../stage/tones';
import { AGENT_TONES, agentColour, agentTone, KG_TOKENS, SITE_TONES, siteColour, siteTone, WORLD_TOKENS, type WorldColors } from './themeTokens';

/** A world reading where each tone resolves to its own name, so a lookup shows which tone it read. */
const COLORS = Object.fromEntries(Object.keys(WORLD_TOKENS).map((tone) => [tone, `colour:${tone}`])) as WorldColors;

describe('siteColour / agentColour', () => {
  it('maps the ordered sets onto --stage-site-N / --stage-agent-N in token order', () => {
    expect(SITE_TONES.map((tone) => WORLD_TOKENS[tone][0])).toEqual([1, 2, 3, 4, 5, 6].map((n) => `--stage-site-${n}`));
    expect(AGENT_TONES.map((tone) => WORLD_TOKENS[tone][0])).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => `--stage-agent-${n}`));
  });

  it('reads the index-th colour, 0-based', () => {
    expect(siteColour(0, COLORS)).toBe('colour:site1');
    expect(siteColour(5, COLORS)).toBe('colour:site6');
    expect(agentColour(0, COLORS)).toBe('colour:agent1');
    expect(agentColour(6, COLORS)).toBe('colour:agent7');
  });

  it('wraps past the end of the set, deterministically', () => {
    expect(siteColour(6, COLORS)).toBe('colour:site1');
    expect(siteColour(13, COLORS)).toBe('colour:site2');
    expect(agentColour(7, COLORS)).toBe('colour:agent1');
    expect(agentColour(15, COLORS)).toBe('colour:agent2');
    expect(siteColour(4, COLORS)).toBe(siteColour(4, COLORS));
  });

  it('never leaves the set for a negative, fractional or non-finite index', () => {
    expect(siteTone(-1)).toBe('site6');
    expect(agentTone(-8)).toBe('agent7');
    expect(siteTone(2.9)).toBe('site3');
    expect(agentTone(Number.NaN)).toBe('agent1');
    expect(siteTone(Number.POSITIVE_INFINITY)).toBe('site1');
  });

  it('tone and colour agree', () => {
    for (let i = -10; i < 20; i += 1) {
      expect(siteColour(i, COLORS)).toBe(COLORS[siteTone(i)]);
      expect(agentColour(i, COLORS)).toBe(COLORS[agentTone(i)]);
    }
  });
});

describe('the World tones', () => {
  it('read the world palette tokens, not the board or shell ones', () => {
    expect(WORLD_TOKENS.ground[0]).toBe('--stage-ground');
    expect(WORLD_TOKENS.groundRing[0]).toBe('--stage-ground-ring');
    expect(WORLD_TOKENS.fog[0]).toBe('--stage-fog');
    expect(WORLD_TOKENS.sky[0]).toBe('--stage-sky');
    expect(WORLD_TOKENS.buildingBody[0]).toBe('--stage-building-body');
    expect(WORLD_TOKENS.roof[0]).toBe('--stage-roof');
  });
});

describe('regression: the mark palette stays within its uniform', () => {
  // WP-B first put the 23 World tones into KG_TOKENS, which the stage uploads as the marks' palette uniform:
  // 112 tones against 96 slots threw at module load and took down every Knowledge view.
  it('holds no more tones than the palette has slots', () => {
    expect(TONE_ORDER.length).toBeLessThanOrEqual(PALETTE_SIZE);
    expect(Object.keys(KG_TOKENS).length).toBeLessThanOrEqual(96);
  });

  it('keeps the World tones out of the mark palette', () => {
    for (const tone of Object.keys(WORLD_TOKENS)) expect(Object.keys(KG_TOKENS), tone).not.toContain(tone);
  });
});
