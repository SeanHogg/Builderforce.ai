import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const listEngagementBoard = vi.fn();
const listEngagementTasks = vi.fn();
const listMyDeliverables = vi.fn();

vi.mock('@/lib/freelance/engagements', () => ({
  listEngagementBoard: (...a: unknown[]) => listEngagementBoard(...a),
  listEngagementTasks: (...a: unknown[]) => listEngagementTasks(...a),
  requestReview: vi.fn(),
}));
vi.mock('@/lib/freelance/deliverables', () => ({
  submitDeliverable: vi.fn(),
  listMyDeliverables: (...a: unknown[]) => listMyDeliverables(...a),
}));
vi.mock('@/components/freelance/NotificationsPanel', () => ({ default: () => null }));

import FreelancerWorkspacePage from './page';

const board = { engagementId: 'e1', projectName: 'Proj', title: null, tenantName: null };

describe('FreelancerWorkspacePage', () => {
  it('regression: a failed task load surfaces the error instead of rendering an empty list', async () => {
    listEngagementBoard.mockResolvedValue([board]);
    listEngagementTasks.mockRejectedValue(new Error('Tasks unavailable'));
    listMyDeliverables.mockResolvedValue([]);

    render(<FreelancerWorkspacePage />);

    expect(await screen.findByText('Tasks unavailable')).toBeTruthy();
  });

  it('regression: a failed deliverables load surfaces the error too', async () => {
    listEngagementBoard.mockResolvedValue([board]);
    listEngagementTasks.mockResolvedValue([]);
    listMyDeliverables.mockRejectedValue(new Error('Deliverables unavailable'));

    render(<FreelancerWorkspacePage />);

    expect(await screen.findByText('Deliverables unavailable')).toBeTruthy();
  });

  it('regression: one failing load keeps the other half (tasks shown, deliverables error reported)', async () => {
    listEngagementBoard.mockResolvedValue([board]);
    listEngagementTasks.mockResolvedValue([{ id: 1, title: 'Build the thing', key: 'T-1', status: 'open', description: null }]);
    listMyDeliverables.mockRejectedValue(new Error('Deliverables unavailable'));

    render(<FreelancerWorkspacePage />);

    expect(await screen.findByText('Deliverables unavailable')).toBeTruthy();
    expect(screen.getByText('Build the thing')).toBeTruthy();
  });

  it('regression: switching engagement clears the previous engagement\'s tasks when the new load fails', async () => {
    const board2 = { engagementId: 'e2', projectName: 'Other', title: null, tenantName: null };
    listEngagementBoard.mockResolvedValue([board, board2]);
    listEngagementTasks.mockImplementation(async (id: string) => {
      if (id === 'e1') return [{ id: 1, title: 'Stale task', key: 'T-1', status: 'open', description: null }];
      throw new Error('Tasks unavailable');
    });
    listMyDeliverables.mockResolvedValue([]);

    render(<FreelancerWorkspacePage />);
    expect(await screen.findByText('Stale task')).toBeTruthy();

    fireEvent.click(screen.getByText('Other'));

    expect(await screen.findByText('Tasks unavailable')).toBeTruthy();
    expect(screen.queryByText('Stale task')).toBeNull();
  });
});
