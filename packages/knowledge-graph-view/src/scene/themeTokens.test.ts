import { describe, expect, it } from 'vitest';
import { AGENT_TONES, agentColour, agentTone, KG_TOKENS, SITE_TONES, siteColour, siteTone, type ThemeColors } from './themeTokens';

/** A theme reading where each tone resolves to its own name, so a lookup shows which tone it read. */
const COLORS = Object.fromEntries(Object.keys(KG_TOKENS).map((tone) => [tone, `colour:${tone}`])) as ThemeColors;

describe('siteColour / agentColour', () => {
  it('maps the ordered sets onto --stage-site-N / --stage-agent-N in token order', () => {
    expect(SITE_TONES.map((tone) => KG_TOKENS[tone][0])).toEqual([1, 2, 3, 4, 5, 6].map((n) => `--stage-site-${n}`));
    expect(AGENT_TONES.map((tone) => KG_TOKENS[tone][0])).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => `--stage-agent-${n}`));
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
    expect(KG_TOKENS.ground[0]).toBe('--stage-ground');
    expect(KG_TOKENS.groundRing[0]).toBe('--stage-ground-ring');
    expect(KG_TOKENS.fog[0]).toBe('--stage-fog');
    expect(KG_TOKENS.sky[0]).toBe('--stage-sky');
    expect(KG_TOKENS.buildingBody[0]).toBe('--stage-building-body');
    expect(KG_TOKENS.roof[0]).toBe('--stage-roof');
  });
});
