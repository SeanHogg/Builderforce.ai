// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ search: '', replace: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => '/create',
  useSearchParams: () => new URLSearchParams(nav.search),
}));

import { CreationAppFilter } from './CreationAppFilter';

beforeEach(() => {
  nav.search = '';
  nav.replace.mockReset();
});

describe('CreationAppFilter — the library\'s app-only + stage filter', () => {
  it('regression: "Apps only" narrows the library to boards with an app, keeping the rest of the query', () => {
    nav.search = 'project=7';
    render(<CreationAppFilter />);
    const toggle = screen.getByRole('button', { name: 'canvasLibrary.appsOnly' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('group', { name: 'canvasLibrary.home.filterLabel' })).toBeNull();
    fireEvent.click(toggle);
    expect(nav.replace).toHaveBeenCalledWith('/create?project=7&filter=build', { scroll: false });
  });

  it('regression: with apps on, the stage filter writes ?stage= and All clears it', () => {
    nav.search = 'filter=build&stage=making';
    render(<CreationAppFilter />);
    expect(screen.getByRole('button', { name: 'canvasLibrary.appsOnly' })).toHaveAttribute('aria-pressed', 'true');
    const group = screen.getByRole('group', { name: 'canvasLibrary.home.filterLabel' });
    expect(within(group).getByRole('button', { name: 'canvasLibrary.home.filterMaking' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(group).getByRole('button', { name: 'canvasLibrary.home.filterLive' }));
    expect(nav.replace).toHaveBeenLastCalledWith('/create?filter=build&stage=live', { scroll: false });
    fireEvent.click(within(group).getByRole('button', { name: 'canvasLibrary.home.filterAll' }));
    expect(nav.replace).toHaveBeenLastCalledWith('/create?filter=build', { scroll: false });
  });

  it('regression: the stage filter draws icons, and only the chosen stage shows its text', () => {
    nav.search = 'filter=build&stage=making';
    render(<CreationAppFilter />);
    const stages = within(screen.getByRole('group', { name: 'canvasLibrary.home.filterLabel' })).getAllByRole('button');
    expect(stages.every((stage) => stage.querySelector('svg') !== null)).toBe(true);
    expect(stages.map((stage) => stage.getAttribute('data-shown'))).toEqual([null, 'true', null]);
  });

  it('turning apps off drops the stage too', () => {
    nav.search = 'filter=build&stage=live';
    render(<CreationAppFilter />);
    fireEvent.click(screen.getByRole('button', { name: 'canvasLibrary.appsOnly' }));
    expect(nav.replace).toHaveBeenCalledWith('/create', { scroll: false });
  });
});
