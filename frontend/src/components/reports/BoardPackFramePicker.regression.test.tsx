import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { UNNAMED_SESSION } from '@builderforce/creation-canvas-contract';

vi.mock('@/components/Select', () => ({
  Select: (props: React.SelectHTMLAttributes<HTMLSelectElement>) => <select {...props} />,
}));
vi.mock('@/lib/reports/useBoardPackPicker', () => ({
  useBoardPackPicker: () => ({
    sessions: [{ id: 's1', title: 'Budget' }, { id: 's2', title: UNNAMED_SESSION }],
    sessionsLoading: false, frames: [], framesLoading: false, error: null,
  }),
}));

import { BoardPackFramePicker } from './BoardPackFramePicker';

it('regression: a board nobody named is offered under the default of the person\'s language, and a named one under its name', () => {
  render(<BoardPackFramePicker sessionId="" subjectRef="" onSession={vi.fn()} onFrame={vi.fn()} />);
  expect(screen.getByRole('option', { name: 'creationCanvas.untitledSession' })).toHaveValue('s2');
  expect(screen.getByRole('option', { name: 'Budget' })).toHaveValue('s1');
  expect(screen.queryByText(UNNAMED_SESSION)).toBeNull();
});
