// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useOpenWorldProjectMenu, useWorldHeaderHost, useWorldHeaderToolsMount, useWorldProjectSites, useWorldProjectSitesSink, WorldHeaderToolsProvider } from './worldHeaderTools';

it('regression: what the World says of its sites reaches the picker and does not draw the World again', () => {
  const drawn = vi.fn();
  let publish: ReturnType<typeof useWorldProjectSitesSink> = null;
  const TopBar = () => <div ref={useWorldHeaderToolsMount()} />;
  const Picker = () => <p data-testid="sites">{useWorldProjectSites()?.sites.map(({ title }) => title).join() ?? 'none'}</p>;
  /** Reads what `CanvasWorldSurface` reads. */
  const World = () => {
    useWorldHeaderHost();
    useOpenWorldProjectMenu();
    publish = useWorldProjectSitesSink();
    drawn();
    return null;
  };
  render(<WorldHeaderToolsProvider><TopBar /><Picker /><World /></WorldHeaderToolsProvider>);
  const before = drawn.mock.calls.length;
  act(() => publish!({ heading: 'Sites', sites: [{ rootId: 'r1', title: 'shop' }], current: 'r1', selectRoot: () => {} }));
  expect(screen.getByTestId('sites').textContent).toBe('shop');
  act(() => publish!(null));
  expect(screen.getByTestId('sites').textContent).toBe('none');
  expect(drawn).toHaveBeenCalledTimes(before);
});
