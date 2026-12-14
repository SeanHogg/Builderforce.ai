import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { WorkspaceViewBar } from './WorkspaceViewBar';
import { CanvasTopBarActions } from './CanvasTopBarActions';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

describe('WorkspaceViewBar — the ONE view bar', () => {
  it('regression: draws one tablist with the seven workspace views in order', () => {
    render(<WorkspaceViewBar surface="graph" setSurface={vi.fn()} collapsed={false} />);
    const tabs = within(screen.getByRole('tablist', { name: 'Workspace view' })).getAllByRole('tab');
    expect(tabs.map((tab) => tab.getAttribute('title'))).toEqual(['World', 'Board', 'Preview', 'Code', 'Data', 'Runs', 'Insights']);
    expect(screen.getAllByRole('tablist')).toHaveLength(1);
  });

  it('lights the tab for the open surface and opens a view’s surface when pressed', () => {
    const setSurface = vi.fn();
    render(<WorkspaceViewBar surface="operate" setSurface={setSurface} collapsed={false} />);
    expect(screen.getByRole('tab', { name: 'Runs' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'Insights' }));
    expect(setSurface).toHaveBeenCalledWith('insights', null, undefined);
    fireEvent.click(screen.getByRole('tab', { name: 'Code' }));
    expect(setSurface).toHaveBeenLastCalledWith('app', null, 'operate');
  });

  it('lights nothing while a surface that is not a view is open', () => {
    render(<WorkspaceViewBar surface="ideas" setSurface={vi.fn()} collapsed={false} />);
    expect(screen.getAllByRole('tab').filter((tab) => tab.getAttribute('aria-selected') === 'true')).toHaveLength(0);
  });
});

describe('CanvasTopBarActions', () => {
  it('regression: returns null without a board on stage', () => {
    const { container } = render(<CanvasTopBarActions />);
    expect(container).toBeEmptyDOMElement();
  });
});
