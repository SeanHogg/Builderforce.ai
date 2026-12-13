// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import { reportSiteRun, resetSiteRuns } from '@/lib/workspace/siteRunRegistry';
import { SiteRunBadge } from './SiteRunBadge';
import { SiteRunControl } from './SiteRunControl';
import { boardViewFor } from './stage/CanvasBoardStage';

afterEach(() => resetSiteRuns());

describe('SiteRunControl — the ONE Play/Stop', () => {
  const run = (phase: 'idle' | 'starting' | 'live' | 'failed' | 'blocked', active: boolean) => ({ phase, active, toggle: vi.fn() });

  it('says Play when the site is not running and runs it', () => {
    const state = run('idle', false);
    render(<SiteRunControl run={state} />);
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(state.toggle).toHaveBeenCalledTimes(1);
  });

  it('says Stop while it is live, and is disabled while it starts', () => {
    const { rerender } = render(<SiteRunControl run={run('live', true)} />);
    expect(screen.getByRole('button', { name: 'Stop' })).toBeEnabled();
    rerender(<SiteRunControl run={run('starting', true)} />);
    expect(screen.getByRole('button', { name: 'Starting…' })).toBeDisabled();
  });

  it('offers Play again after a failed run', () => {
    render(<SiteRunControl run={run('failed', false)} />);
    expect(screen.getByRole('button', { name: 'Play' })).toBeEnabled();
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

describe('boardViewFor', () => {
  it('regression: the App surface leaves the board drawn as the board (the preview no longer replaces the canvas)', () => {
    expect(boardViewFor('app')).toBe('graph');
  });

  it('every other runtime still takes the centre', () => {
    expect(boardViewFor('operate')).toBe('operate');
    expect(boardViewFor('chat')).toBe('chat');
    expect(boardViewFor('graph')).toBe('graph');
  });
});
