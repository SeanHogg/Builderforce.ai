import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import type { DesktopInstallers } from '@builderforce/desktop-installers';

const windowsOnly: DesktopInstallers = {
  version: '2026.12.23',
  releaseUrl: 'https://github.com/SeanHogg/builderforce-inference/releases/tag/v2026.12.23',
  windows: 'https://dl/win.exe',
  macArm: null,
  macIntel: null,
  linux: null,
};

const fetchDesktopInstallers = vi.fn();
vi.mock('@/lib/desktop/desktopApi', () => ({
  DESKTOP_RELEASES_URL: 'https://github.com/SeanHogg/builderforce-inference/releases/latest',
  fetchDesktopInstallers: () => fetchDesktopInstallers(),
}));

import { DesktopDownload } from './DesktopDownload';

function pretendToBrowseOn(userAgent: string) {
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(userAgent);
}

afterEach(() => {
  vi.restoreAllMocks();
  fetchDesktopInstallers.mockReset();
});

/** Where the main button goes when there is no installer for this computer. */
describe('DesktopDownload fallback', () => {
  it('regression: the compact header button falls back to /download, not GitHub', async () => {
    fetchDesktopInstallers.mockRejectedValue(new Error('offline'));
    pretendToBrowseOn('Mozilla/5.0 (Windows NT 10.0; Win64; x64)');
    render(<DesktopDownload variant="compact" />);

    await waitFor(() => expect(fetchDesktopInstallers).toHaveBeenCalled());
    expect(screen.getByRole('link')).toHaveAttribute('href', '/download');
  });

  it('regression: on a phone the compact button opens /download', async () => {
    fetchDesktopInstallers.mockResolvedValue(windowsOnly);
    pretendToBrowseOn('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)');
    render(<DesktopDownload variant="compact" />);

    await waitFor(() => expect(fetchDesktopInstallers).toHaveBeenCalled());
    expect(screen.getByRole('link')).toHaveAttribute('href', '/download');
  });

  it('uses the caller\'s fallbackHref for the main button when no installer is known', async () => {
    fetchDesktopInstallers.mockRejectedValue(new Error('offline'));
    pretendToBrowseOn('Mozilla/5.0 (Windows NT 10.0; Win64; x64)');
    render(<DesktopDownload variant="section" fallbackHref="/download" />);

    const [primary] = screen.getAllByRole('link');
    expect(primary).toHaveAttribute('href', '/download');
  });

  it('still links the direct installer when there is one, whatever the fallback', async () => {
    fetchDesktopInstallers.mockResolvedValue(windowsOnly);
    pretendToBrowseOn('Mozilla/5.0 (Windows NT 10.0; Win64; x64)');
    render(<DesktopDownload variant="section" fallbackHref="/download" />);

    await waitFor(() => expect(screen.getAllByRole('link')[0]).toHaveAttribute('href', 'https://dl/win.exe'));
  });
});
