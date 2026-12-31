/**
 * @vitest-environment jsdom
 *
 * The visit counters live in localStorage, so this one needs a browser: the
 * `lib` project runs in node, where `window` is not defined.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API_ERROR_EVENT } from './errors/apiErrorEvent';
import { resetTransportFailureWindow } from './errors/transportFailure';
import { writeStoredInferenceMode } from './localFirst/webInferenceMode';

vi.mock('./auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./auth')>()),
  checkUnauthorizedAndRedirect: vi.fn(),
  getStoredTenantToken: vi.fn(() => null),
  getStoredWebToken: vi.fn(() => null),
}));

vi.mock('@/i18n/config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/i18n/config')>()),
  readLocaleCookie: vi.fn(() => 'en'),
}));

const { beginVisit, getVisitId, trackVisitorEvent } = await import('./visitorJourney');

const VISIT_KEY = 'bf_visit_id';
const VISIT_SEEN_KEY = 'bf_visit_last_seen';
const VISIT_COUNT_KEY = 'bf_visit_count';
const IDLE_MS = 30 * 60 * 1000;

/** A visitor who was last here `agoMs` ago, on their `count`-th visit. */
function priorVisit(count: number, agoMs: number) {
  window.localStorage.setItem(VISIT_KEY, 'visit-earlier');
  window.localStorage.setItem(VISIT_COUNT_KEY, String(count));
  window.localStorage.setItem(VISIT_SEEN_KEY, String(Date.now() - agoMs));
}

describe('beginVisit', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('reports the first-ever visit as visit 1, not returning', () => {
    expect(beginVisit()).toMatchObject({ visitNumber: 1, returning: false });
  });

  it('reports the SECOND visit as returning', () => {
    // The regression this exists for: the counters used to be read before the
    // visit was minted, so a second visit saw a stored count of 1, evaluated
    // `1 > 1`, and recorded the one visitor who definitely came back as new.
    priorVisit(1, IDLE_MS + 1000);
    expect(beginVisit()).toMatchObject({ visitNumber: 2, returning: true });
  });

  it('counts a later visit in order', () => {
    priorVisit(4, IDLE_MS + 1000);
    expect(beginVisit()).toMatchObject({ visitNumber: 5, returning: true });
  });

  it('does not open a second visit inside the idle window', () => {
    priorVisit(2, 60 * 1000);
    const visit = beginVisit();
    expect(visit.visitId).toBe('visit-earlier');
    expect(visit.visitNumber).toBe(2);
  });

  it('mints a visit id that later reads agree with', () => {
    const { visitId } = beginVisit();
    expect(visitId).toBeTruthy();
    expect(getVisitId()).toBe(visitId);
  });
});

describe('visitor event flush', () => {
  beforeEach(async () => {
    resetTransportFailureWindow();
    localStorage.setItem('bf_visitor_id', 'visitor-test');
    writeStoredInferenceMode('hybrid');
    vi.stubGlobal('navigator', { onLine: true });
    // Loaded so the policy module is in place; the transport itself reads the light gate synchronously.
    await import('./localFirst/platformPolicy');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('does not POST while the device is offline', () => {
    vi.stubGlobal('navigator', { onLine: false });
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    trackVisitorEvent({ kind: 'page_view', path: '/create/local-x' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not raise the global error toast when the events POST never arrives', async () => {
    const seen: unknown[] = [];
    window.addEventListener(API_ERROR_EVENT, (event) => {
      seen.push((event as CustomEvent).detail);
    });
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    trackVisitorEvent({ kind: 'page_view', path: '/create/local-x' });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(String(fetchMock.mock.calls[0]![0])).toContain('/api/visitor/events');
    expect(seen).toHaveLength(0);
  });
});
