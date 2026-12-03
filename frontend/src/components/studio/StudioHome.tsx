'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ChatInput, type ComposerStarters } from '@/components/ChatInput';
import { applyTemplateEntry } from '@/lib/templates/apply';
import { UpgradeModal } from '@/components/UpgradeModal';
import { StudioApps } from './StudioApps';
import { StudioRecentProjects } from './StudioRecentProjects';
import { useStartStudioSession } from './useStartStudioSession';
import styles from './StudioHome.module.css';

/**
 * The Studio home: "What will you build?".
 *
 * Inside the site's own chrome — `/studio` is a public page for a guest (`lib/shellRouting.ts`,
 * `PUBLIC_SHELL_PATHS`) and an app-shell destination once signed in (`rendersAppShell`), so the
 * header is the one every other page has and this renders a `<section>`, never a second
 * `<main>` (the shell provides `<main id="main-content">`).
 *
 * No sign-in to start: "Build it" opens a creation session — a guest's `local-<uuid>` or a
 * server session — on the Studio lens (`/studio/<id>`), the canvas's App surface drawn as
 * prompt + preview. "Your apps" is every board with an app — this browser's and the
 * workspace's — reopened in Studio; below it, any durable Studio projects from before,
 * which open in the Studio IDE.
 */
export function StudioHome() {
  const t = useTranslations('studio.home');
  const { start, busy, error, planError, clearPlanError } = useStartStudioSession(t('startFailed'));
  const [prompt, setPrompt] = useState('');
  const router = useRouter();
  // Starting points from `+`, inside the box — the same as every other prompt. A prompt
  // entry seeds the box; an installable one opens its setup in the templates gallery.
  const starters = useMemo<ComposerStarters>(() => ({
    onSelect: (entry) => applyTemplateEntry(entry, {
      onPrompt: setPrompt,
      onInstall: (key) => router.push(`/templates?open=${encodeURIComponent(key)}`),
    }),
  }), [router]);

  return (
    // Mobile: the header is ~56px and the bottom nav 56px+, so a ~660px-tall phone
    // cannot afford 10vh (≈66px) of air above the heading — the composer fell off
    // the first viewport. clamp keeps desktop (tall vh → capped 120px) untouched.
    <section className={styles.page}>
      <div className={styles.hero}>
        <h1 className="ui-text-hero">{t('title')}</h1>
        <p className="ui-text-lede">{t('subtitle')}</p>
      </div>
      {/* THE one composer every prompt uses — not a page-local textarea and button. */}
      <div className={styles.composer}>
      <ChatInput
        value={prompt}
        onChange={setPrompt}
        onSubmit={() => start(prompt)}
        placeholder={t('placeholder')}
        ariaLabel={t('promptLabel')}
        submitLabel={t('submit')}
        disabled={busy}
        rows={3}
        showVoice
        starters={starters}
        // Fixed next steps, the same chips every prompt shows — a chip seeds the box.
        suggestions={[
          { id: 'landing', label: t('suggestLanding'), onSelect: () => setPrompt(t('suggestLandingPrompt')) },
          { id: 'booking', label: t('suggestBooking'), onSelect: () => setPrompt(t('suggestBookingPrompt')) },
          { id: 'dashboard', label: t('suggestDashboard'), onSelect: () => setPrompt(t('suggestDashboardPrompt')) },
        ]}
      />
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <StudioApps />
      {/* A different entity from the apps above: durable Studio IDE projects (`/studio/project/<id>`), not canvas boards. */}
      <StudioRecentProjects />
      <UpgradeModal error={planError} onClose={clearPlanError} />
    </section>
  );
}
