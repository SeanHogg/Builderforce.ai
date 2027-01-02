import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { trackActivity } from '@/lib/activity/tracker';
import { setConsentPromptOpen } from '@/lib/analyticsConsent';
import { readSectionTourHistory } from '@/lib/onboarding/browserSectionTourHistory';
import { useSectionTour } from './useSectionTour';

vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));

describe('useSectionTour step completion', () => {
  it('records each confirmed step once per start, including Finish', () => {
    const event = 'creation_tutorial_step_completed';
    const { result } = renderHook(() => useSectionTour({
      sectionId: 'creation-canvas',
      version: 2,
      audienceId: null,
      stepCompletedEvent: event,
    }));
    const completed = () => vi.mocked(trackActivity).mock.calls.filter(([kind]) => kind === event);

    act(() => result.current.openOffer());
    act(() => result.current.start());
    expect(completed()).toHaveLength(0);
    act(() => result.current.next(2));
    act(() => result.current.back());
    act(() => result.current.next(2));
    act(() => result.current.next(2));
    expect(completed()).toEqual([1, 2].map((step) => [
      event, { metadata: { sectionId: 'creation-canvas', tourVersion: 2, step } },
    ]));
    expect(result.current.phase).toBe('idle');

    act(() => result.current.start());
    act(() => result.current.cancel('escape'));
    expect(completed()).toHaveLength(2);
  });
});

describe('two tours on one page', () => {
  beforeEach(() => window.localStorage.clear());
  const mountBoth = () => renderHook(() => ({
    first: useSectionTour({ sectionId: 'objects', version: 1, audienceId: 'u1' }),
    second: useSectionTour({ sectionId: 'chrome', version: 1, audienceId: 'u1' }),
  }));
  const phases = ({ first, second }: ReturnType<typeof mountBoth>['result']['current']) => [first.phase, second.phase];

  it('regression: the second is offered when the first is done with, its visit unspent until then', () => {
    const { result } = mountBoth();
    expect(phases(result.current)).toEqual(['offer', 'idle']);
    expect(readSectionTourHistory('chrome', 'u1')).toBeNull();
    act(() => result.current.first.start());
    expect(phases(result.current)).toEqual(['active', 'idle']);
    act(() => result.current.first.cancel('close'));
    expect(phases(result.current)).toEqual(['idle', 'offer']);
    expect(readSectionTourHistory('chrome', 'u1')?.visits).toBe(1);
  });

  it('regression: one that is asked for takes the place of the one on show', () => {
    const { result } = mountBoth();
    act(() => result.current.second.openOffer());
    expect(phases(result.current)).toEqual(['idle', 'offer']);
  });

  it('regression: one of a screen that is not on show is not offered, and an open one waits for its screen', () => {
    const { result, rerender } = renderHook(({ onScreen }) => useSectionTour({ sectionId: 'board', version: 1, audienceId: 'u1', onScreen }), { initialProps: { onScreen: false } });
    expect(result.current.phase).toBe('idle');
    expect(readSectionTourHistory('board', 'u1')).toBeNull();
    rerender({ onScreen: true });
    expect(result.current.phase).toBe('offer');
    act(() => result.current.start());
    rerender({ onScreen: false });
    expect(result.current.phase).toBe('idle');
    rerender({ onScreen: true });
    expect(result.current.phase).toBe('active');
  });

  it('regression: one that leaves the page lets the next one be offered', () => {
    const before = renderHook(() => useSectionTour({ sectionId: 'objects', version: 1, audienceId: 'u1' }));
    const after = renderHook(() => useSectionTour({ sectionId: 'chrome', version: 1, audienceId: 'u1' }));
    expect(after.result.current.phase).toBe('idle');
    act(() => before.unmount());
    expect(after.result.current.phase).toBe('offer');
  });
});

describe('useSectionTour while the consent card is on screen', () => {
  const mount = () => renderHook(() => useSectionTour({ sectionId: 'consent-gate', version: 1, audienceId: 'u1' }));
  const history = () => readSectionTourHistory('consent-gate', 'u1');

  beforeEach(() => {
    window.localStorage.clear();
    vi.mocked(trackActivity).mockClear();
  });
  afterEach(() => act(() => setConsentPromptOpen(false)));

  it('regression: withholds the automatic offer unspent, then offers once the card closes', () => {
    setConsentPromptOpen(true);
    const { result } = mount();
    expect(result.current.phase).toBe('idle');
    expect(history()).toBeNull();
    expect(trackActivity).not.toHaveBeenCalled();

    act(() => setConsentPromptOpen(false));
    expect(result.current.phase).toBe('offer');
    expect(history()?.visits).toBe(1);
    expect(vi.mocked(trackActivity).mock.calls.map(([kind]) => kind))
      .toEqual(['onboarding_section_visited', 'onboarding_tour_offer_shown']);
  });

  it('still opens the offer on request', () => {
    setConsentPromptOpen(true);
    const { result } = mount();
    act(() => result.current.openOffer());
    expect(result.current.phase).toBe('offer');
  });
});
