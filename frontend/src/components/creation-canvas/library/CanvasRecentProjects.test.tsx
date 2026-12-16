import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchProjects } from '@/lib/api';
import { reportBackgroundFailure } from '@/lib/reportError';

vi.mock('@/lib/api', () => ({ fetchProjects: vi.fn() }));
vi.mock('@/lib/viewerSession', () => ({ useViewerSession: () => ({ hasTenant: true }) }));
vi.mock('@/lib/reportError', () => ({ reportBackgroundFailure: vi.fn(async () => true) }));

import { CanvasRecentProjects } from './CanvasRecentProjects';

describe('CanvasRecentProjects', () => {
  beforeEach(() => {
    vi.mocked(fetchProjects).mockReset();
    vi.mocked(reportBackgroundFailure).mockClear();
  });

  it('regression: a failed project load is REPORTED and shown as a localized line, never swallowed into an empty list', async () => {
    vi.mocked(fetchProjects).mockRejectedValue(new Error('network down'));
    render(<CanvasRecentProjects />);

    expect(await screen.findByText('canvasLibrary.home.recentFailed')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'canvasLibrary.home.recentTitle' })).toBeInTheDocument();
    expect(reportBackgroundFailure).toHaveBeenCalledWith(expect.objectContaining({
      title: 'CanvasRecentProjectsLoadFailed',
      message: 'network down',
      level: 'warning',
    }));
  });

  it('lists the projects the old composer made, each opening on its canvas board', async () => {
    vi.mocked(fetchProjects).mockResolvedValue([
      { id: 7, name: 'Booking app', origin: 'studio', updated_at: '2026-11-01T10:00:00Z' },
      { id: 8, name: 'Other project', origin: 'ide', updated_at: '2026-11-02T10:00:00Z' },
    ] as unknown as Awaited<ReturnType<typeof fetchProjects>>);
    render(<CanvasRecentProjects />);

    const link = await screen.findByRole('link', { name: /Booking app/ });
    expect(link).toHaveAttribute('href', '/create/build/7');
    expect(screen.queryByText('Other project')).not.toBeInTheDocument();
    expect(screen.queryByText('canvasLibrary.home.recentFailed')).not.toBeInTheDocument();
    await waitFor(() => expect(reportBackgroundFailure).not.toHaveBeenCalled());
  });

  it('renders nothing for someone with no projects', async () => {
    vi.mocked(fetchProjects).mockResolvedValue([] as unknown as Awaited<ReturnType<typeof fetchProjects>>);
    const { container } = render(<CanvasRecentProjects />);
    await waitFor(() => expect(fetchProjects).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
