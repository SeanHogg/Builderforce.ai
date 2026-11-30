import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import type { DesktopInstallers } from '@builderforce/desktop-installers';

const installers: DesktopInstallers = {
  version: '2026.11.2',
  releaseUrl: 'https://github.com/SeanHogg/builderforce-inference/releases/tag/v2026.11.2',
  windows: 'https://dl/win.exe',
  macArm: 'https://dl/arm.dmg',
  macIntel: 'https://dl/intel.dmg',
  linux: 'https://dl/linux.deb',
};

const fetchDesktopInstallers = vi.fn();
vi.mock('@/lib/desktop/desktopApi', () => ({
  DESKTOP_RELEASES_URL: 'https://github.com/SeanHogg/builderforce-inference/releases/latest',
  fetchDesktopInstallers: () => fetchDesktopInstallers(),
}));

import { DesktopDownload } from './DesktopDownload';

/** Copy is the passthrough key under the global next-intl mock (src/test/setup.ts). */
function pretendToBrowseOn(userAgent: string) {
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(userAgent);
}

afterEach(() => {
  vi.restoreAllMocks();
  fetchDesktopInstallers.mockReset();
});

describe('DesktopDownload', () => {
  it('regression: reads the installers through the typed client and links one installer per platform', async () => {
    fetchDesktopInstallers.mockResolvedValue(installers);
    pretendToBrowseOn('Mozilla/5.0 (Windows NT 10.0; Win64; x64)');
    render(<DesktopDownload />);

    await waitFor(() => expect(screen.getByText('desktopApp.installer.linuxShort')).toBeInTheDocument());
    expect(fetchDesktopInstallers).toHaveBeenCalledTimes(1);

    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['https://dl/win.exe', 'https://dl/arm.dmg', 'https://dl/intel.dmg', 'https://dl/linux.deb']);
  });

  it('regression: the compact variant is the one button for the visitor\'s own computer', async () => {
    fetchDesktopInstallers.mockResolvedValue(installers);
    pretendToBrowseOn('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)');
    render(<DesktopDownload variant="compact" />);

    await waitFor(() => expect(screen.getByRole('link')).toHaveAttribute('href', 'https://dl/arm.dmg'));
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('regression: before the installers load, or when the read fails, the button opens the Synapse release list', async () => {
    fetchDesktopInstallers.mockRejectedValue(new Error('offline'));
    pretendToBrowseOn('Mozilla/5.0 (Windows NT 10.0; Win64; x64)');
    render(<DesktopDownload variant="section" />);

    const [primary] = screen.getAllByRole('link');
    expect(primary).toHaveAttribute('href', 'https://github.com/SeanHogg/builderforce-inference/releases/latest');
    expect(primary.getAttribute('href')).not.toContain('builderforce-spawn');
  });
});
