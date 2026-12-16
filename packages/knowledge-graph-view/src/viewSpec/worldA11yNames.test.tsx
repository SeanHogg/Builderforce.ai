// @vitest-environment jsdom
/** Accessible names that say what is on screen: the ask pill (label in name) and the timeline's play and speed buttons. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { askCards } from '@builderforce/agent-world/stage';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import type { WorldActivity } from './worldActivity';
import { WorldAskCard } from './WorldAskCard';
import { WorldTimeline } from './WorldTimeline';
import { fillTemplate } from '../template';

afterEach(cleanup);

describe('accessible names', () => {
    it('regression: the ask pill\'s name starts with the text it shows, then the question', () => {
        const card = askCards([{ id: 'q', agentId: 'a', kind: 'question', question: 'Which?', options: ['a'], ts: 1 }], undefined, false)[0]!;
        const activity: WorldActivity = { agents: [{ id: 'a', role: 'Worker' }], cards: [card], copy, focusedChat: undefined, hiddenChats: new Set(),
            focusAsk: vi.fn(), selectAgent: vi.fn(), onAnswer: undefined, registerStage: () => () => {} };
        render(<WorldAskCard card={card} activity={activity} variant="pill" />);
        const pill = screen.getByRole('button', { name: `${copy.askPillQuestion} Which?` });
        expect(pill.textContent).toBe(copy.askPillQuestion);
    });

    it('regression: play says what it will do (no pressed state on top of a flipping label); speed keeps its visible name', () => {
        render(<WorldTimeline copy={copy} value={{ mode: 'live' }} onChange={vi.fn()} activity={[{ agentId: 'a', path: 'a.ts', seq: 1, ts: 0 }]} onScrub={vi.fn()} />);
        expect(screen.getByTestId('agent-world-play').hasAttribute('aria-pressed')).toBe(false);
        expect(screen.getByRole('button', { name: '1×' }).getAttribute('title')).toBe(fillTemplate(copy.replaySpeed, { speed: '1×' }));
    });
});
