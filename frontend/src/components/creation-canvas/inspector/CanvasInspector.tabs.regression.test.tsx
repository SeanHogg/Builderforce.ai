import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
vi.mock('./inspectorContext', () => ({
  useInspectorBindings: () => ({
    nodes: [], edges: [], members: [], timeline: [], brainTrace: [], focus: null, sessionId: 's1', persistence: 'local', role: 'owner', editable: true,
    onChange: vi.fn(),
  }),
}));

import type { CreationFlowNode } from '../CreationNode';
import { Inspector } from './CanvasInspector';

const tab = (name: string) => screen.getByRole('tab', { name });

it('regression: Details and Activity are icon tabs, and the open one shows its name and its body', () => {
  render(<Inspector node={{ id: 'n1', position: { x: 0, y: 0 }, data: { kind: 'note', title: 'Plan' } } as CreationFlowNode} />);
  for (const name of ['Details', 'Activity']) {
    expect(tab(name).querySelector('svg')).not.toBeNull();
    expect(tab(name)).toHaveAttribute('title', name);
  }
  expect(tab('Details')).toHaveAttribute('data-shown', 'true');
  expect(tab('Activity')).not.toHaveAttribute('data-shown');
  expect(screen.getByDisplayValue('Plan')).toBeInTheDocument();

  fireEvent.click(tab('Activity'));
  expect(tab('Activity')).toHaveAttribute('data-shown', 'true');
  expect(tab('Details')).not.toHaveAttribute('data-shown');
  expect(screen.queryByDisplayValue('Plan')).toBeNull();
  expect(screen.getByText('Collaboration starts when you save')).toBeInTheDocument();
});
