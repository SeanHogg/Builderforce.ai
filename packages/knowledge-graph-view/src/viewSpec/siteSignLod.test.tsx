// @vitest-environment jsdom
/** The site sign's LOD pips are one meter for assistive tech: named, valued and spoken; the pips themselves are decoration. */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import type { SiteSignState } from './agentWorldTypes';
import { SiteSign, siteLod } from './SiteSign';
import { fillTemplate } from '../template';

describe('regression: the LOD pips are a meter', () => {
    it.each<SiteSignState>([
        { status: 'ready' },
        { status: 'stale' },
        { status: 'loading', filesDone: 5, filesTotal: 10 },
        { status: 'idle' },
    ])('regression: a $status site reports its level of detail as the meter value', (site) => {
        render(<SiteSign site={site} copy={copy} />);
        const meter = screen.getByRole('meter', { name: copy.siteLod });
        const level = siteLod(site);
        expect(meter.getAttribute('aria-valuemin')).toBe('0');
        expect(meter.getAttribute('aria-valuemax')).toBe('3');
        expect(meter.getAttribute('aria-valuenow')).toBe(String(level));
        expect(meter.getAttribute('aria-valuetext')).toBe(fillTemplate(copy.siteLodNow, { n: level }));
    });

    it('regression: the pips are hidden from assistive tech and lit by data-on, not aria-current', () => {
        render(<SiteSign site={{ status: 'stale' }} copy={copy} />);
        const pips = Array.from(screen.getByRole('meter', { name: copy.siteLod }).querySelectorAll('i'));
        expect(pips).toHaveLength(4);
        for (const pip of pips) {
            expect(pip.getAttribute('aria-hidden')).toBe('true');
            expect(pip.hasAttribute('aria-current')).toBe(false);
        }
        expect(pips.map(pip => pip.hasAttribute('data-on'))).toEqual([true, true, true, false]);
    });
});
