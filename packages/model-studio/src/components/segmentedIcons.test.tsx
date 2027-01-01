import { expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { ModelStudio } from '../ModelStudio';
import { makeTestHost, renderWithHost } from '../testing/testHost.test-util';

/** Each choice between two ways of working hands the host an icon, so the host can draw it as icon only until it is chosen. */
it.each([
  ['evaluate', { 'benchmark.mode.train': 'brain', 'benchmark.mode.score': 'target' }],
  ['optimize', { 'modelStudio.container.notebook': 'knowledge', 'modelStudio.container.browser': 'monitor' }],
] as const)('regression: the %s modes each carry an icon, and picking one still chooses it', (initialTab, icons) => {
  const host = makeTestHost({ engines: { ...makeTestHost().engines, runContainerTraining: vi.fn() } });
  renderWithHost(<ModelStudio initialTab={initialTab} projectId={7} />, host);
  for (const [name, icon] of Object.entries(icons)) {
    const option = screen.getByRole('button', { name });
    expect(option.getAttribute('data-icon')).toBe(icon);
    fireEvent.click(option);
    expect(option.getAttribute('aria-pressed')).toBe('true');
  }
});
