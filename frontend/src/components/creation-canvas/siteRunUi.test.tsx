// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import { reportSiteRun, resetSiteRuns, type SiteRunPhase } from '@/lib/workspace/siteRunRegistry';
import { SiteRunBadge } from './SiteRunBadge';
import { AGENT_WORLD_COPY_EN as copy } from '@builderforce/knowledge-graph-view';
import { ObjectPanel } from '@builderforce/knowledge-graph-view/testing';
import { objectViewOf } from './stage/useObjectView';

/** The site's ONE Play/Stop is the World object panel's run button, drawn from the site's contributed run state. */
function RunButtonOf({ run }: { run: { phase: SiteRunPhase; active: boolean; toggle: () => void } }) {
  return <ObjectPanel copy={copy} view={objectViewOf({ run }, { title: 'Site', onClose: () => {}, bodySlot: () => {} })} />;
}

afterEach(() => resetSiteRuns());

describe('SiteRunControl — the ONE Play/Stop', () => {
  const run = (phase: 'idle' | 'starting' | 'live' | 'failed' | 'blocked', active: boolean) => ({ phase, active, toggle: vi.fn() });

  it('says Play when the site is not running and runs it', () => {
    const state = run('idle', false);
    render(<RunButtonOf run={state} />);
    fireEvent.click(screen.getByRole('button', { name: copy.play }));
    expect(state.toggle).toHaveBeenCalledTimes(1);
  });

  it('says Stop while it is live, and is disabled while it starts', () => {
    const { rerender } = render(<RunButtonOf run={run('live', true)} />);
    expect(screen.getByRole('button', { name: copy.stop })).toBeEnabled();
    const starting = run('starting', true);
    rerender(<RunButtonOf run={starting} />);
    // It stays in the keyboard order, says it is disabled, and does nothing.
    const button = screen.getByRole('button', { name: copy.startingVeil });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(button);
    expect(starting.toggle).not.toHaveBeenCalled();
  });

  it('offers Play again after a failed run', () => {
    render(<RunButtonOf run={run('failed', false)} />);
    expect(screen.getByRole('button', { name: copy.play })).toBeEnabled();
  });
});

describe('SiteRunBadge — a running site\'s place in the world', () => {
  it('shows only for the site that is running, never for its sibling', () => {
    render(<><SiteRunBadge nodeId="a" kind="build" /><SiteRunBadge nodeId="b" kind="build" /></>);
    expect(screen.queryByRole('status')).toBeNull();
    act(() => reportSiteRun('a', 'live'));
    expect(screen.getByTestId('site-run-badge-a')).toHaveTextContent('Running');
    expect(screen.queryByTestId('site-run-badge-b')).toBeNull();
  });

  it('is drawn for no other kind of object', () => {
    reportSiteRun('n', 'live');
    render(<SiteRunBadge nodeId="n" kind="sticky" />);
    expect(screen.queryByTestId('site-run-badge-n')).toBeNull();
  });

  it('a site that is starting or stopped wears no badge', () => {
    reportSiteRun('a', 'starting');
    render(<SiteRunBadge nodeId="a" kind="build" />);
    expect(screen.queryByTestId('site-run-badge-a')).toBeNull();
  });
});
