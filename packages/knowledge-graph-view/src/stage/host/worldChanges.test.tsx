// @vitest-environment jsdom
import { render, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS } from '../../labels';
import { ChangesPanelContext, type ChangesPanelData } from '../../surface/changes/changesContext';
import type { WorkingChangeSet } from '../../surface/changes/types';
import { WorldActivityContext, type WorldActivity } from '../../viewSpec/worldActivity';
import { figureTone } from '../agents/figureColours';
import { WorldElevator } from './WorldElevator';
import { agentsByFile, elevatorActivityOf, fileRefIn, useWorldChanges, worldChangeCounts } from './worldChanges';

const ref = (path: string) => `src:sys::${path}`;
const set: WorkingChangeSet = {
    files: [
        { path: 'api/routes.ts', status: 'modified', added: 10, removed: 2 },
        { path: 'api/useCase.ts', status: 'added', added: 2, removed: 1 },
        { path: 'web/page.tsx', status: 'modified' },
    ],
    running: true, writes: 3, origin: 'workingTree',
};
const panel = (s: WorkingChangeSet | null): ChangesPanelData => ({
    port: { current: () => s, subscribe: () => () => undefined }, set: s, rootId: 'sys', reviewed: true, lights: 'lit', onUpdateReview: undefined,
});
const activity = (agents: WorldActivity['agents'], hidden: string[] = []): WorldActivity => ({
    agents, cards: [], copy: {} as WorldActivity['copy'], focusedChat: undefined, hiddenChats: new Set(hidden),
    focusAsk: vi.fn(), selectAgent: vi.fn(), onAnswer: undefined, registerStage: () => () => undefined,
});
const crew: WorldActivity['agents'] = [
    { id: 'impl', role: 'Implement', focus: 'api/routes.ts', colorIndex: 2 },
    { id: 'rev', role: 'Review', name: 'Reviewer', focus: ref('api/useCase.ts#Charge'), colorIndex: 4 },
    { id: 'idle', role: 'Idle' },
    { id: 'chat', role: 'Chat', focus: 'api/routes.ts', chatId: 'c1' },
];

describe('the code city\'s change feed', () => {
    it('names a file by its graph ref: a path against the root, a symbol by its file', () => {
        expect(fileRefIn('sys', 'api/routes.ts')).toBe(ref('api/routes.ts'));
        expect(fileRefIn(null, ref('api/useCase.ts#Charge'))).toBe(ref('api/useCase.ts'));
        expect(fileRefIn(null, 'api/routes.ts')).toBeNull();
    });

    it('keeps only counted files, sorted by ref, never negative', () => {
        expect(worldChangeCounts('sys', [...set.files, { path: 'db/repo.ts', status: 'modified', added: -4, removed: 3 }])).toEqual([
            [ref('api/routes.ts'), 10, 2], [ref('api/useCase.ts'), 2, 1], [ref('db/repo.ts'), 0, 3],
        ]);
        expect(worldChangeCounts('sys', undefined)).toEqual([]);
    });

    it('puts each agent at its file in its figure\'s colour; none without a focus', () => {
        const byFile = agentsByFile('sys', crew.slice(0, 3));
        expect([...byFile.keys()]).toEqual([ref('api/routes.ts'), ref('api/useCase.ts')]);
        expect(byFile.get(ref('api/useCase.ts'))).toEqual([{ id: 'rev', label: 'Reviewer', tone: figureTone('rev') }]);
        expect(byFile.get(ref('api/routes.ts'))![0]!.tone).toMatch(/^agent[1-7]$/);
        expect(elevatorActivityOf([], new Map())).toBeUndefined();
    });
});

describe('regression: the elevator is fed from the change set and the workforce', () => {
    const wrap = (s: WorkingChangeSet | null, agents: WorldActivity['agents'], hidden?: string[]) => ({ children }: { children: ReactNode }) => (
        <ChangesPanelContext.Provider value={panel(s)}><WorldActivityContext.Provider value={activity(agents, hidden)}>{children}</WorldActivityContext.Provider></ChangesPanelContext.Provider>
    );

    it('populates elevatorActivity (changes and agents by file ref) and the placement counts', () => {
        const { result } = renderHook(() => useWorldChanges(), { wrapper: wrap(set, crew, ['c1']) });
        expect(result.current.counts).toEqual([[ref('api/routes.ts'), 10, 2], [ref('api/useCase.ts'), 2, 1]]);
        const elevator = result.current.elevator!;
        expect(elevator.changes?.get(ref('api/routes.ts'))).toEqual({ add: 10, del: 2 });
        // A hidden chat's agent is not on the stage, so it is not in the elevator either.
        expect(elevator.agents?.get(ref('api/routes.ts'))?.map(a => a.id)).toEqual(['impl']);

        const floors = { buildingId: 'api', floors: [
            { layerId: 'presentation', label: 'Presentation', number: 2, selected: false, files: [ref('api/routes.ts')] },
            { layerId: 'application', label: 'Application', number: 1, selected: true, files: [ref('api/useCase.ts')] },
        ] };
        const screen = render(<WorldElevator elevator={floors} zoom={DEFAULT_KNOWLEDGE_GRAPH_LABELS.surface.zoom} narrow={false} onFloor={vi.fn()} activity={elevator} />);
        const top = screen.getByRole('button', { name: 'Floor 2 · Presentation' });
        expect(top.querySelector('[data-floor-changes]')?.textContent).toBe('±12');
        const dot = top.querySelector<HTMLElement>('[data-floor-agents] i')!;
        expect(dot.getAttribute('title')).toBe('Implement');
        expect(elevator.agents?.get(ref('api/routes.ts'))?.[0]?.tone).toBe(figureTone('impl'));
        expect(screen.getByRole('button', { name: 'Floor 1 · Application' }).querySelector('[data-floor-changes]')?.textContent).toBe('±3');
    });

    it('feeds nothing with no change set and nobody at a file', () => {
        const { result } = renderHook(() => useWorldChanges(), { wrapper: wrap(null, [{ id: 'idle', role: 'Idle' }]) });
        expect(result.current).toEqual({ counts: undefined, elevator: undefined });
    });
});
