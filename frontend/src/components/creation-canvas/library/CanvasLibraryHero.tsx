// No `'use client'`: imported only by the canvas library's client island, so it is already on the client side of the boundary.

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ChatInput, type ComposerStarters } from '@/components/ChatInput';
import { applyTemplateEntry } from '@/lib/templates/apply';
import { useStartCanvasSession } from './useStartCanvasSession';
import styles from './CanvasLibraryHome.module.css';

/**
 * The top of the canvas library: "What will you build?" — the composer that used to be the Studio
 * home. A section inside the library's own `<main>`, never a second one.
 *
 * No sign-in to start: "Build it" opens a creation session — a guest's board on this device or a
 * workspace board — on its App surface (`useStartCanvasSession`).
 */
export function CanvasLibraryHero() {
  const t = useTranslations('canvasLibrary.home');
  const { start, busy, error, composer } = useStartCanvasSession(t('startFailed'));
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
    <section className={styles.page} aria-labelledby="canvas-library-hero-title">
      <div className={styles.hero}>
        <h1 id="canvas-library-hero-title" className="ui-text-hero">{t('title')}</h1>
        <p className="ui-text-lede">{t('subtitle')}</p>
      </div>
      {/* THE one composer every prompt uses — not a page-local textarea and button. */}
      <div className={styles.composer}>
        <ChatInput
          {...composer}
          value={prompt}
          onChange={setPrompt}
          onSubmit={() => start(prompt)}
          placeholder={t('placeholder')}
          ariaLabel={t('promptLabel')}
          submitLabel={t('submit')}
          disabled={busy}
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
    </section>
  );
}
