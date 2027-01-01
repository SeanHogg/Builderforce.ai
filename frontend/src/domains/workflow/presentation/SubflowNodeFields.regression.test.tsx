import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { UNNAMED_SESSION } from '@builderforce/creation-canvas-contract';

vi.mock('@/components/Select', () => ({
  Select: (props: React.SelectHTMLAttributes<HTMLSelectElement>) => <select {...props} />,
}));
vi.mock('@/lib/builderforceApi', async (original) => ({
  ...(await original<object>()),
  creationSessionsApi: { list: async () => ({ sessions: [{ id: 's1', title: 'Budget' }, { id: 's2', title: UNNAMED_SESSION }] }) },
}));
vi.mock('@/domains/canvas/presentation/useSubflowBoards', () => ({ readSubflowBoardFresh: async () => null }));

import { SubflowNodeFields } from './SubflowNodeFields';

it('regression: a canvas nobody named is offered under the default of the person\'s language, which is not written into the step', async () => {
  const patchConfig = vi.fn();
  render(<SubflowNodeFields config={{}} setConfig={vi.fn()} patchConfig={patchConfig} />);
  const option = await screen.findByRole('option', { name: 'creationCanvas.untitledSession' });
  expect(screen.getByRole('option', { name: 'Budget' })).toHaveValue('s1');

  fireEvent.change(option.closest('select')!, { target: { value: 's2' } });
  expect(patchConfig).toHaveBeenCalledWith({ canvasSessionId: 's2', canvasTitle: UNNAMED_SESSION, definitionId: '' });
});
