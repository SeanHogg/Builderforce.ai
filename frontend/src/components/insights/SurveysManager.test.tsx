import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useToast } from '@/components/ToastProvider';
import { devexApi, type DevexCampaign } from '@/lib/devexApi';
import { SurveysManager } from './SurveysManager';

vi.mock('@/components/RoleGate', () => ({
  RoleGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const campaign = (over: Partial<DevexCampaign> = {}): DevexCampaign => ({
  id: 5, tenantId: 1, segmentId: null, templateId: null, title: 'June pulse', periodMonth: '2026-06',
  status: 'open', anonymous: false, recipientCount: null, openedAt: '2026-06-01', closedAt: null,
  createdAt: '2026-06-01', responseCount: 0, ...over,
});

describe('SurveysManager', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('regression: a failed campaign close reports the error in a toast instead of swallowing it', async () => {
    vi.spyOn(devexApi.templates, 'list').mockResolvedValue([]);
    vi.spyOn(devexApi.campaigns, 'list').mockResolvedValue([campaign()]);
    vi.spyOn(devexApi.campaigns, 'update').mockRejectedValue(new Error('Close refused'));
    render(<SurveysManager />);

    fireEvent.click(await screen.findByRole('button', { name: 'surveys.campaigns.close' }));

    await waitFor(() => expect(useToast().error).toHaveBeenCalledWith('Close refused'));
  });

  it('regression: a failed template delete reports the error in a toast', async () => {
    vi.spyOn(devexApi.templates, 'list').mockResolvedValue([
      { id: 3, name: 'T', questions: [], isActive: true } as never,
    ]);
    vi.spyOn(devexApi.campaigns, 'list').mockResolvedValue([]);
    vi.spyOn(devexApi.templates, 'remove').mockRejectedValue(new Error('Delete refused'));
    render(<SurveysManager />);

    fireEvent.click(await screen.findByRole('button', { name: 'surveys.templates.delete' }));

    await waitFor(() => expect(useToast().error).toHaveBeenCalledWith('Delete refused'));
  });
});
