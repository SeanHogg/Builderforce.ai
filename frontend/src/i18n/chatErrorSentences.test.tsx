/** Every sentence of the shared error banner and the transcript's error row comes from the reader's own catalog, in all five. */
import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { DEFAULT_CHAT_ERROR_LABELS } from '@seanhogg/builderforce-brain-ui';

type Catalog = Record<string, Record<string, unknown>>;
const h = vi.hoisted(() => ({ messages: {} as Record<string, Record<string, unknown>> }));
vi.mock('next-intl', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next-intl')>()),
  useMessages: () => h.messages,
  useTranslations: (ns: string) => (key: string) => h.messages[ns]?.[key],
}));
vi.mock('@/lib/brain/downloadBrowserModel', () => ({ downloadBrowserModel: vi.fn() }));
vi.mock('@/lib/localFirst/useWebInferenceMode', () => ({
  useWebInferenceMode: () => ({ value: 'hybrid', onChange: vi.fn(), chosen: true, signedIn: true }),
}));

import { useModelRemedies } from '@/components/brain/useModelRemedies';
import de from './messages/de.json';
import en from './messages/en.json';
import es from './messages/es.json';
import fr from './messages/fr.json';
import zh from './messages/zh.json';
import { useBrainTimelineLabels } from './useBrainTimelineLabels';

/** What the signed-in panel words itself, beside its own handlers (`BrainErrorBanner`). */
const PANEL_OWN = ['reconnect', 'upgrade', 'upgradeToPlan', 'addCard', 'signIn', 'signInToProvider', 'dismiss'];
const REMEDY_FIELDS = Object.keys(DEFAULT_CHAT_ERROR_LABELS).filter((field) => !PANEL_OWN.includes(field)) as Array<keyof typeof DEFAULT_CHAT_ERROR_LABELS>;

it.each(Object.entries({ en, de, es, fr, zh }))('regression: %s words every remedy and engine failure, in the banner and the transcript', (lang, catalog) => {
  h.messages = catalog as unknown as Catalog;
  const banner: Partial<typeof DEFAULT_CHAT_ERROR_LABELS> = renderHook(() => useModelRemedies(vi.fn(), 'composer-1')).result.current.labels!;
  const row = renderHook(() => useBrainTimelineLabels()).result.current.chatError!;
  for (const field of REMEDY_FIELDS) {
    expect(banner[field], field).toBeTruthy();
    if (lang !== 'en') expect(banner[field], field).not.toBe(DEFAULT_CHAT_ERROR_LABELS[field]);
  }
  for (const field of ['gpuLost', 'modelFormatUnsupported', 'promptRefused', 'localReasonVram', 'engineDetached'] as const) expect(row[field], field).toBe(banner[field]);
});
