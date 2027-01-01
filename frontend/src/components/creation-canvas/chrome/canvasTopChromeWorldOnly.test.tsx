import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { TestTopChrome } from '../testing/topChrome';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

/**
 * THERE IS ONLY THE WORLD. The chrome draws no strip of surfaces (World · Board · Preview · Code · Data · Runs · Insights ·
 * Chat · Ideas · Knowledge) and no strip of stages (Idea · Make · Run · Measure · Reach): a surface is an object in the World,
 * and the session's phase is in its details.
 */
function expectNoStrip() {
  expect(screen.queryByTestId('canvas-surface-strip')).toBeNull();
  expect(screen.queryByTestId('workspace-view-bar')).toBeNull();
  expect(screen.queryByRole('tablist')).toBeNull();
  expect(screen.queryByRole('group', { name: 'Canvas view' })).toBeNull();
  for (const name of ['World', 'Board', 'Preview', 'Code', 'Data', 'Runs', 'Insights']) expect(screen.queryByRole('tab', { name })).toBeNull();
  for (const name of ['Chat', 'Ideas', 'Knowledge', /^(Idea|Make|Run|Measure|Reach)\b/]) expect(screen.queryByRole('button', { name })).toBeNull();
  expect(screen.queryAllByRole('tab')).toHaveLength(0);
}

describe('regression: no strip of surfaces or stages on the World Canvas', () => {
  it('regression: the World draws neither', () => {
    render(<TestTopChrome worldTools />);
    expectNoStrip();
    expect(screen.queryByTestId('surface-tools-world')).toBeNull();
  });

  it('regression: a surface drawn on its own has neither, only the way back to the World', () => {
    const setSurface = vi.fn();
    render(<TestTopChrome surface="page" setSurface={setSurface} />);
    expectNoStrip();
    fireEvent.click(screen.getByTestId('surface-tools-world'));
    expect(setSurface).toHaveBeenCalledWith('room');
    expect(screen.getByTestId('surface-tools-world')).toHaveAccessibleName('Back to the world');
    // The location leads there too.
    fireEvent.click(within(screen.getByTestId('agent-world-location')).getByRole('button', { name: 'World' }));
    expect(setSurface).toHaveBeenCalledTimes(2);
  });
});
