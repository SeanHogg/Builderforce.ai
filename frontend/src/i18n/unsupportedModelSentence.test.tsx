/** The web hands the shared error banner and the transcript the model list's own sentence, not a second string. */
import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const messages = vi.hoisted(() => ({ brain: { timeline: {} }, chatInput: { localReasonArchitecture: 'Nicht unterstützt.' } }));
vi.mock('next-intl', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next-intl')>()),
  useMessages: () => messages,
  useTranslations: (ns: string) => (key: string) => `${ns}.${key}`,
}));
vi.mock('@/lib/brain/downloadBrowserModel', () => ({ downloadBrowserModel: vi.fn() }));
vi.mock('@/lib/localFirst/useWebInferenceMode', () => ({
  useWebInferenceMode: () => ({ value: 'hybrid', onChange: vi.fn(), chosen: true, signedIn: true }),
}));

import { useModelRemedies } from '@/components/brain/useModelRemedies';
import { useBrainTimelineLabels } from './useBrainTimelineLabels';

it('regression: the transcript reads it from chatInput', () => {
  const { result } = renderHook(() => useBrainTimelineLabels());
  expect(result.current.chatError?.localReasonArchitecture).toBe('Nicht unterstützt.');
});

it('regression: the banner reads it from chatInput', () => {
  const { result } = renderHook(() => useModelRemedies(vi.fn(), 'composer-1'));
  expect(result.current.labels?.localReasonArchitecture).toBe('chatInput.localReasonArchitecture');
});
