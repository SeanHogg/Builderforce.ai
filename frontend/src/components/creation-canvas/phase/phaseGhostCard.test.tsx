import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { boardRectToGround, type WorldSign } from '@builderforce/knowledge-graph-view';
import { GHOST_CARD_GAP, GHOST_CARD_HEIGHT, GHOST_CARD_WIDTH } from '@/lib/canvasPhaseLens';
import type { CreationFlowNode } from '../CreationNode';
import { ALL_SIGNALS, renderWithPhase } from './testPhaseProvider';
import { PhaseGhostCard, usePhaseGhost } from './PhaseGhostCard';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

const object = (id: string, kind: string, position = { x: 0, y: 0 }, measured?: { width: number; height: number }) =>
  ({ id, type: 'creation', position, ...(measured && { measured }), data: { kind, title: id } }) as CreationFlowNode;

/** Stands in for the World: it gives the sign the element the card is drawn into. */
const drawn = vi.fn<(sign: WorldSign | null) => void>();
/** The sign the last render put up. */
const sign = () => drawn.mock.lastCall?.[0];
function Ground({ nodes = [] }: { nodes?: CreationFlowNode[] }) {
  const ghost = usePhaseGhost(nodes);
  drawn(ghost.sign);
  return <>{ghost.sign && <div ref={ghost.sign.slot} />}{ghost.card}</>;
}

// `usePhoneViewport` is `false` in jsdom by design; the phone case has to be driven.
const viewport = vi.hoisted(() => ({ phone: false }));
vi.mock('@/lib/usePhoneViewport', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/usePhoneViewport')>()),
  usePhoneViewport: () => viewport.phone,
}));

const ghost = () => screen.queryByTestId('canvas-phase-ghost');

describe('PhaseGhostCard — where the phase\'s first object would go', () => {
  beforeEach(() => {
    window.localStorage.clear();
    viewport.phone = false;
    drawn.mockClear();
  });

  describe('visibility', () => {
    it('draws on an empty board in a ready phase', () => {
      renderWithPhase(<Ground />, { phase: 'idea' });
      expect(ghost()).toBeInTheDocument();
      expect(ghost()).toHaveAttribute('data-ready', 'true');
    });

    it('draws when the board holds only cards the phase is NOT about', () => {
      renderWithPhase(<Ground nodes={[object('n', 'note')]} />, { phase: 'measure', signals: ALL_SIGNALS });
      expect(ghost()).toBeInTheDocument();
    });

    it('draws nothing once a card the phase brings forward exists', () => {
      renderWithPhase(<Ground nodes={[object('n', 'note'), object('k', 'kpi', { x: 300, y: 0 })]} />, { phase: 'measure', signals: ALL_SIGNALS });
      expect(sign()).toBeNull();
      expect(ghost()).toBeNull();
    });

    it('draws nothing when the lens is off', () => {
      window.localStorage.setItem('builderforce:create:phaseFocus', 'false');
      renderWithPhase(<Ground />, { phase: 'idea' });
      expect(ghost()).toBeNull();
    });

    it('draws nothing on a phone — the path card covers it there', () => {
      viewport.phone = true;
      renderWithPhase(<Ground />, { phase: 'idea' });
      expect(ghost()).toBeNull();
    });

    it('draws nothing outside a canvas', () => {
      render(<Ground />);
      expect(ghost()).toBeNull();
    });
  });

  describe('position', () => {
    const board = () => [object('a', 'note', { x: 0, y: 80 }, { width: 300, height: 100 }), object('b', 'note', { x: 500, y: 20 })];

    it('stands on the ground just right of the board, top-aligned with it', () => {
      renderWithPhase(<Ground nodes={board()} />, { phase: 'idea' });
      const at = boardRectToGround({ x: 500 + GHOST_CARD_WIDTH + GHOST_CARD_GAP, y: 20, width: GHOST_CARD_WIDTH, height: GHOST_CARD_HEIGHT });
      expect(sign()).toMatchObject({ x: at.x, z: at.z, width: at.width });
    });

    it('keeps its sign through an edit that moves nothing', () => {
      const { rerenderWithPhase } = renderWithPhase(<Ground nodes={board()} />, { phase: 'idea' });
      const first = sign();
      expect(first).toBeTruthy();
      drawn.mockClear();
      rerenderWithPhase(<Ground nodes={board()} />);
      expect(sign()).toBe(first);
    });
  });

  describe('content', () => {
    it('offers Brain and a hand-add in a READY phase', () => {
      const { askBrain, appendAtCenter } = renderWithPhase(<PhaseGhostCard />, { phase: 'idea' });
      expect(ghost()).toHaveAccessibleName('Where the first Idea object goes');
      expect(screen.getByText('Nothing here yet')).toBeInTheDocument();
      expect(screen.getByText('Add the first Idea object')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Let Brain capture an idea' }));
      expect(askBrain).toHaveBeenCalledWith('Capture my idea as an idea card: the problem, who has it, and the riskiest assumption.');

      fireEvent.click(screen.getByRole('button', { name: 'Add Idea' }));
      expect(appendAtCenter).toHaveBeenCalledWith('idea');
    });

    it('names what is missing in an UNREADY phase, and offers that step instead', () => {
      // Measure on a board with an idea and an app but nothing live.
      const { askBrain, publishApp } = renderWithPhase(<PhaseGhostCard />, { phase: 'measure', signals: { hasIdea: true, hasApp: true } });
      expect(ghost()).toHaveAttribute('data-ready', 'false');
      expect(screen.getByText('Not yet · needs Run')).toBeInTheDocument();
      expect(screen.getByText('Put the app live before you measure it')).toBeInTheDocument();
      // No hand-add: the phase's own first object is not the next step yet.
      expect(screen.queryByRole('button', { name: /^Add / })).toBeNull();

      // Going live is the app's own Publish panel, opened by the canvas — not a Brain turn.
      fireEvent.click(screen.getByRole('button', { name: 'Publish the app' }));
      expect(publishApp).toHaveBeenCalledTimes(1);
      expect(askBrain).not.toHaveBeenCalled();
    });

    it('names the FIRST missing requirement when several are', () => {
      renderWithPhase(<PhaseGhostCard />, { phase: 'reach', signals: {} });
      expect(screen.getByText('Not yet · needs Idea')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Let Brain capture it' })).toBeInTheDocument();
    });

    it('offers no hand-add to a viewer who cannot edit', () => {
      renderWithPhase(<PhaseGhostCard />, { phase: 'idea', appendAtCenter: null });
      expect(screen.getByRole('button', { name: 'Let Brain capture an idea' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Add Idea' })).toBeNull();
    });
  });
});
