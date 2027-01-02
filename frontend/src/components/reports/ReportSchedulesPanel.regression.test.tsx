/** The schedule form is one workspace's: a switch closes it, with the board picked in it. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => vi.fn() }));
vi.mock('@/components/RoleGate', () => ({ RoleGate: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/components/SlideOutPanel', () => ({
  SlideOutPanel: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? <div>{children}</div> : null),
}));
vi.mock('@/i18n/useFormat', () => ({ useFormat: () => ({ dateTime: String }) }));
vi.mock('@/components/Select', () => ({
  Select: (props: React.SelectHTMLAttributes<HTMLSelectElement>) => <select {...props} />,
}));
vi.mock('@/lib/reports/useReportSchedules', () => ({
  useReportSchedules: () => ({ schedules: [], loading: false, error: null, create: vi.fn(), update: vi.fn(), remove: vi.fn() }),
}));
vi.mock('./BoardPackFramePicker', () => ({
  BoardPackFramePicker: ({ sessionId, onSession }: { sessionId: string; onSession: (id: string) => void }) => (
    <button type="button" onClick={() => onSession('board-of-a')}>{`board: ${sessionId}`}</button>
  ),
}));

import { startClientCacheSession } from '@/infrastructure/http/readThrough';
import { ReportSchedulesPanel } from './ReportSchedulesPanel';

const openBoardPack = () => {
  fireEvent.click(screen.getByText('financeHub.reports.new'));
  fireEvent.change(screen.getByLabelText('financeHub.reports.field.type'), { target: { value: 'board_pack' } });
};

it('regression: a switch of workspace closes the form, and the next one starts with no board picked', async () => {
  render(<ReportSchedulesPanel />);
  openBoardPack();
  fireEvent.click(screen.getByText(/^board:/));
  await waitFor(() => expect(screen.getByText('board: board-of-a')).toBeInTheDocument());

  await act(async () => startClientCacheSession());
  expect(screen.queryByText(/^board:/)).toBeNull();
  expect(screen.queryByLabelText('financeHub.reports.field.type')).toBeNull();

  openBoardPack();
  expect(screen.getByText(/^board:/)).toHaveTextContent(/^board:$/);
});
