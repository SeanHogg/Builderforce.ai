'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { DESKTOP_RELEASES_URL, fetchDesktopInstallers, type DesktopInstallers } from '@/lib/desktop/desktopApi';
import { DOWNLOAD_PAGE_PATH } from '@/lib/desktop/downloadPage';
import styles from './desktopDownload.module.css';

type Platform = 'windows' | 'mac' | 'linux' | 'other';

/** `hero` = the big button with the other-computer links, `section` = the same in a marketing
 *  band, `compact` = the header's size: the button alone. */
export type DesktopDownloadVariant = 'hero' | 'section' | 'compact';

function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|Android/i.test(ua)) return 'other';
  if (/Windows/i.test(ua)) return 'windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'mac';
  if (/Linux|X11/i.test(ua)) return 'linux';
  return 'other';
}

/** The platform never changes while the page is open; there is nothing to subscribe to. */
const noSubscription = () => () => {};

/**
 * THE desktop download: one click to the Synapse installer for the computer the visitor is on,
 * read from the newest release (`/api/spawn/downloads`). Marketing, the Spawn pages and the
 * header all render this, so no two places can point at different files. Before the installers
 * load, or on a phone, it opens the release list instead of doing nothing.
 *
 * `fallbackHref` is where the main button goes when there is no installer for this computer.
 * The header's compact button and the marketing sections send it to `/download`, which
 * explains every way to get Synapse and the bfi command line. `/download` itself keeps
 * the default, the release list, so the button never links to the page it is on.
 */
export function DesktopDownload({ variant = 'hero', centered = false, fallbackHref }: {
  variant?: DesktopDownloadVariant;
  centered?: boolean;
  fallbackHref?: string;
}) {
  const t = useTranslations('desktopApp');
  // The server renders the any-computer button; the browser swaps in its own platform.
  const platform = useSyncExternalStore<Platform>(noSubscription, detectPlatform, () => 'other');
  const [installers, setInstallers] = useState<DesktopInstallers | null>(null);

  useEffect(() => {
    // No installers yet → the button keeps its release-list fallback; nothing to report.
    fetchDesktopInstallers().then(setInstallers, () => setInstallers(null));
  }, []);

  const fallback = installers?.releaseUrl ?? DESKTOP_RELEASES_URL;
  const primaryFallback = fallbackHref ?? (variant === 'compact' ? DOWNLOAD_PAGE_PATH : fallback);
  const direct = platform === 'windows' ? installers?.windows
    : platform === 'mac' ? installers?.macArm
    : platform === 'linux' ? installers?.linux
    : null;
  const label = platform === 'windows' ? t('installer.windows')
    : platform === 'mac' ? t('installer.mac')
    : platform === 'linux' ? t('installer.linux')
    : t('download');

  const others = [
    platform !== 'windows' && installers?.windows ? { href: installers.windows, label: t('installer.windowsShort') } : null,
    platform !== 'mac' && installers?.macArm ? { href: installers.macArm, label: t('installer.macArm') } : null,
    installers?.macIntel ? { href: installers.macIntel, label: t('installer.macIntel') } : null,
    platform !== 'linux' && installers?.linux ? { href: installers.linux, label: t('installer.linuxShort') } : null,
  ].filter((o): o is { href: string; label: string } => o !== null);

  if (variant === 'compact') {
    return <a href={direct ?? primaryFallback} className={styles.small}>{label}</a>;
  }
  return (
    <div className={`${styles.download} ${centered ? styles.centered : ''}`}>
      <a href={direct ?? primaryFallback} className={variant === 'section' ? styles.section : styles.big}>
        <span aria-hidden>⬇</span> {label}
      </a>
      <p className={styles.fine}>
        {platform === 'other' && <>{t('installer.needsComputer')} </>}
        {others.length > 0 && <>{t('installer.alsoFor')} </>}
        {others.map((o, i) => (
          <span key={o.href}>{i > 0 && ' · '}<a href={o.href} className={styles.inlineLink}>{o.label}</a></span>
        ))}
        {others.length === 0 && <a href={fallback} className={styles.inlineLink} target="_blank" rel="noopener noreferrer">{t('installer.all')}</a>}
      </p>
      {/* Until the installers are publisher-signed (ROADMAP: "Installers ship unsigned"), the
          first launch meets an OS warning; one line saying which button to press beats a
          visitor deciding the download is broken. Delete these with that entry. */}
      {platform === 'windows' && <p className={styles.firstRun}>{t('installer.firstRunWindows')}</p>}
      {platform === 'mac' && <p className={styles.firstRun}>{t('installer.firstRunMac')}</p>}
    </div>
  );
}
