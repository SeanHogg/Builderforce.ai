// @vitest-environment jsdom
/** The session's name, phase and next step, which the old header spread over a title, a strip of stages and a badge. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PhaseStepper } from '../phase/PhaseStepper';
import { renderWithPhase, type PhaseHarnessOptions } from '../phase/testPhaseProvider';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { SessionDetails } from './SessionDetails';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
const rename = vi.hoisted(() => vi.fn());
vi.mock('@/components/navigation/useRecentBoards', () => ({ useRecentBoards: () => ({ entries: [], loading: false, failed: false }) }));
vi.mock('@/components/navigation/useBoardRenames', () => ({ useBoardRenames: () => ({ refusals: 0, rename, shownTitle: (_id: string, title: string) => title }) }));

beforeEach(() => { rename.mockClear(); });

const details = (canEdit = true) => <CanvasTestValues boardState={{ title: 'Dog walking for towers' } as never} session={{ sessionId: 's1', canEdit }}><SessionDetails /></CanvasTestValues>;
const show = (options: PhaseHarnessOptions = { phase: 'idea', signals: {} }, canEdit = true) => renderWithPhase(details(canEdit), options);

describe('regression: the session\'s name', () => {
  it('is given to the session when the field is left, once', () => {
    show();
    const name = screen.getByTestId('session-details-name');
    expect(name).toHaveValue('Dog walking for towers');
    fireEvent.change(name, { target: { value: '  Tower walks ' } });
    expect(rename).not.toHaveBeenCalled();
    fireEvent.blur(name);
    expect(rename).toHaveBeenCalledExactlyOnceWith('s1', 'Dog walking for towers', 'Tower walks');
  });

  it('Escape forgets what was typed', () => {
    show();
    const name = screen.getByTestId('session-details-name');
    fireEvent.change(name, { target: { value: 'Other' } });
    fireEvent.keyDown(name, { key: 'Escape' });
    expect(name).toHaveValue('Dog walking for towers');
    fireEvent.blur(name);
    expect(rename).not.toHaveBeenCalled();
  });

  it('can only be read by somebody who cannot edit', () => {
    show(undefined, false);
    expect(screen.getByTestId('session-details-name')).toHaveAttribute('readonly');
  });
});

describe('regression: the session\'s phase', () => {
  /** Without a canvas around it the steps still draw — every step simply reads Ready. */
  it('draws the steps without a phase provider, and the details without one have no steps', () => {
    const steps = render(<PhaseStepper phase="make" onPhaseChange={vi.fn()} />);
    expect(screen.getByRole('tab', { name: 'Make, Now' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Run, Ready' })).not.toHaveAttribute('data-ready');
    steps.unmount();
    render(details());
    expect(within(screen.getByTestId('session-details')).queryByRole('tab')).toBeNull();
  });

  /** READINESS (PRD 32 · W3/W13): each row says its state in words and what the phase adds. */
  it('gives each phase row its status line and what it adds', () => {
    const { setPhase } = show({ phase: 'idea', signals: { hasIdea: true } });
    const sheet = within(screen.getByTestId('session-details'));
    expect(sheet.getByRole('tab', { name: 'Idea, Now' })).toHaveTextContent('Now · adds Chat, Ideas, Knowledge, Room');
    const make = sheet.getByRole('tab', { name: 'Make, Ready' });
    expect(make).toHaveAttribute('data-ready', 'true');
    expect(make).toHaveTextContent('Ready · adds App');
    // Run needs an app, which Make builds.
    const run = sheet.getByRole('tab', { name: 'Run, Needs Make' });
    expect(run).toHaveAttribute('data-ready', 'false');
    expect(run).toHaveAttribute('data-state', 'needs');
    expect(run).toHaveTextContent('Needs Make · adds Operate');
    expect(sheet.getByRole('tab', { name: 'Measure, Needs Make' })).toHaveTextContent('adds Insights');
    expect(sheet.getByRole('tab', { name: 'Reach, Needs Make' })).toHaveTextContent('adds Launch');
    // The lock is a sign, not a gate: an unready phase still switches.
    fireEvent.click(run);
    expect(setPhase).toHaveBeenCalledWith('run');
  });

  it('marks a phase whose own output exists as done', () => {
    show({ phase: 'make', signals: { hasIdea: true } });
    expect(screen.getByRole('tab', { name: 'Idea, Done' })).toHaveAttribute('data-state', 'done');
  });

  it('says what an unready phase is missing under the steps, where the header\'s badge opened it', () => {
    show({ phase: 'measure', signals: {} });
    expect(within(screen.getByTestId('session-details')).getAllByTestId('canvas-phase-path')).toHaveLength(1);
  });
});
