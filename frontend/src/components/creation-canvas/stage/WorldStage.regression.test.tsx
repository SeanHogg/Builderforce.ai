// @vitest-environment jsdom
/** regression: `/create` and every session mounted a World of their own, so the 3D stage started again on the way between them. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IN_PAGE_HEADER, notOffered, worldHostProps, type AgentWorldSurfaceProps, type WorldSessions } from '@builderforce/knowledge-graph-view';

const seen = vi.hoisted(() => ({ mounted: 0, gone: 0, props: undefined as unknown }));

vi.mock('@builderforce/knowledge-graph-view', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-graph-view')>()),
  AgentWorldSurface: (props: AgentWorldSurfaceProps) => {
    seen.props = props;
    useEffect(() => { seen.mounted += 1; return () => { seen.gone += 1; }; }, []);
    return <section data-testid="world">{props.stage}{props.session?.tools}{props.tabPanels?.agents}{props.objectView?.body}</section>;
  },
}));

import { cssRules } from '../../../../../packages/knowledge-graph-view/src/testCss';
import { StagedWorld, WorldShell, type WorldShellProps } from './WorldShell';
import { WorldStageHost } from './WorldStageHost';
import { useWorldStage, WorldStageProvider } from './worldStage';

const Board = createContext('none');
const Composer = () => <p data-testid="composer">{useContext(Board)}</p>;
const sessions = (entered: string | null): WorldSessions => ({ list: [], entered, taken: [], enter: () => {}, setArea: async () => ({ ok: true }) });
const NONE = notOffered('noSession');
const offers = (entered: string | null) => worldHostProps({
  editing: entered === null ? NONE : { editable: true } as unknown as NonNullable<AgentWorldSurfaceProps['editing']>,
  people: entered === null ? NONE : [],
  interior: NONE, room: NONE, roomTab: NONE, recorded: NONE, sessionAgents: <></>, controls: IN_PAGE_HEADER,
  sessions: sessions(entered), towns: NONE, build: NONE, notices: [],
});
const own = (entered: string | null): WorldShellProps => ({
  sitesSink: null,
  stage: <canvas data-testid="ground" />,
  ...offers(entered),
  ...(entered !== null && {
    session: { name: entered, tools: <Composer /> },
    places: [{ id: `object:${entered}`, title: entered, landmark: 'card' as const }],
    onPlace: () => {},
    objectView: { title: entered, running: false, onClose: () => {}, body: <p>opened in {entered}</p> },
  }),
});

/** A page or a board on the shell's stage; `onDrop`: what a board hears in its box. */
function OnShow({ entered, onDrop }: { entered: string | null; onDrop?: () => void }) {
  const stage = useWorldStage();
  useEffect(() => (stage && onDrop ? stage.setBox({ onDrop }) : undefined), [onDrop, stage]);
  const world = own(entered);
  return <Board.Provider value={entered ?? 'whole'}>{stage ? <StagedWorld on={stage} world={world} resting={<canvas data-testid="ground" />} /> : <WorldShell {...world} />}</Board.Provider>;
}

const shell = (on: ReactNode, { shown = true, whose = 'w', hosted = true }: { shown?: boolean; whose?: string | null; hosted?: boolean } = {}) => (
  <WorldStageProvider hosted={hosted}><WorldStageHost shown={shown} whose={whose} /><main>{on}</main></WorldStageProvider>
);
const props = () => seen.props as AgentWorldSurfaceProps;
const inPlace = () => screen.getByTestId('world-place').contains(screen.getByTestId('world'));

beforeEach(() => { Object.assign(seen, { mounted: 0, gone: 0, props: undefined }); });
afterEach(cleanup);

describe('one World for the whole World and every session', () => {
  it('regression: it goes on, with its 3D stage, from the whole World to a session, to another one, and back', () => {
    const { rerender } = render(shell(<OnShow key="whole" entered={null} />));
    const ground = screen.getByTestId('ground');
    for (const entered of ['a', 'b', 'a', null]) {
      rerender(shell(<OnShow key={entered ?? 'whole'} entered={entered} />));
      expect(screen.getByTestId('ground')).toBe(ground);
      expect(props().sessions?.entered).toBe(entered);
      expect(inPlace()).toBe(true);
    }
    expect([seen.mounted, seen.gone]).toEqual([1, 0]);
  });

  it('regression: while the next session is on its way the same World waits, with nothing of the last one in it', () => {
    const { rerender } = render(shell(<OnShow key="a" entered="a" />));
    const ground = screen.getByTestId('ground');
    rerender(shell(<p>loading</p>));
    expect(screen.getByTestId('ground')).toBe(ground);
    expect(screen.getByTestId('world-stage-base').contains(ground)).toBe(true);
    const { session, editing, places, people, onPlace, tools, objectView, interactive, sessions: kept } = props();
    expect([session, editing, places, people, onPlace, tools, objectView]).toEqual(Array(7).fill(undefined));
    expect(interactive).toBe(false);
    expect(kept?.entered).toBe('a');
    expect(screen.queryByTestId('composer')).toBeNull();
    expect(screen.queryByText('opened in a')).toBeNull();
    rerender(shell(<OnShow key="b" entered="b" />));
    expect(screen.getByTestId('ground')).toBe(ground);
    expect([seen.mounted, seen.gone]).toEqual([1, 0]);
  });

  it('regression: a World that waits is not covered by the next board\'s own ground, and only while it waits', () => {
    const waits = () => screen.getByTestId('world-stage-base').hasAttribute('data-world-held');
    const { rerender } = render(shell(<OnShow key="a" entered="a" />));
    expect(waits()).toBe(false);
    rerender(shell(<p>loading</p>));
    expect(waits()).toBe(true);
    rerender(shell(<OnShow key="b" entered="b" />));
    expect(waits()).toBe(false);
    rerender(shell(<p>settings</p>, { shown: false }));
    expect(waits()).toBe(false);
    // jsdom applies no stylesheet: both elements a board stands on give their ground up for it, full screen excepted.
    const rule = cssRules(readFileSync(resolve(__dirname, '../CreationCanvas.module.css'), 'utf8')).find(({ selectors }) => selectors.some((name) => name.includes('[data-world-held]')));
    expect(rule?.selectors).toEqual([
      ':global([data-world-held]) ~ * .canvasShell:not([data-fullscreen=\'true\'])', ':global([data-world-held]) ~ * .flowWrap',
    ]);
    expect(rule?.body).toContain('background:transparent');
  });

  it('regression: a direct visit to a session has its World at once, and the whole World goes on from it', () => {
    const { rerender } = render(shell(<OnShow key="a" entered="a" />));
    const ground = screen.getByTestId('ground');
    expect(inPlace()).toBe(true);
    expect(props().sessions?.entered).toBe('a');
    rerender(shell(<OnShow key="whole" entered={null} />));
    expect(screen.getByTestId('ground')).toBe(ground);
    expect([seen.mounted, seen.gone]).toEqual([1, 0]);
  });

  it('regression: a draft claimed in place at sign-in goes on in the same World, as the workspace\'s board', () => {
    const { rerender } = render(shell(<OnShow key="local:a" entered="a" />, { whose: null }));
    const ground = screen.getByTestId('ground');
    rerender(shell(<OnShow key="server:a" entered="a" />, { whose: 'w' }));
    expect(screen.getByTestId('ground')).toBe(ground);
    expect(inPlace()).toBe(true);
    expect(screen.getAllByTestId('composer')).toHaveLength(1);
    expect([seen.mounted, seen.gone]).toEqual([1, 0]);
  });

  it('regression: what a board draws in it keeps the board\'s own state, and goes with the board', () => {
    const { rerender } = render(shell(<OnShow key="a" entered="a" />));
    expect(screen.getByTestId('composer').textContent).toBe('a');
    expect(screen.getByTestId('world').contains(screen.getByTestId('composer'))).toBe(true);
    expect(screen.getByText('opened in a')).toBeTruthy();
    rerender(shell(<OnShow key="b" entered="b" />));
    expect(screen.getByTestId('composer').textContent).toBe('b');
    expect(screen.queryByText('opened in a')).toBeNull();
  });

  it('regression: what is dropped on the World reaches the board on show, and no other', () => {
    const a = vi.fn(), b = vi.fn();
    const { rerender } = render(shell(<OnShow key="a" entered="a" onDrop={a} />));
    fireEvent.drop(screen.getByTestId('ground'));
    expect([a.mock.calls.length, b.mock.calls.length]).toEqual([1, 0]);
    rerender(shell(<OnShow key="b" entered="b" onDrop={b} />));
    fireEvent.drop(screen.getByTestId('ground'));
    expect([a.mock.calls.length, b.mock.calls.length]).toEqual([1, 1]);
  });
});

describe('the World goes, once', () => {
  it('regression: on a route that does not show it', () => {
    const { rerender } = render(shell(<OnShow key="a" entered="a" />));
    rerender(shell(<p>settings</p>, { shown: false }));
    expect(screen.queryByTestId('world')).toBeNull();
    expect([seen.mounted, seen.gone]).toEqual([1, 1]);
  });

  it('regression: a World nobody is on show in is not kept for another workspace', () => {
    const { rerender } = render(shell(<OnShow key="a" entered="a" />));
    rerender(shell(<p>loading</p>));
    expect(screen.getByTestId('world')).toBeTruthy();
    rerender(shell(<p>loading</p>, { whose: 'other' }));
    expect(screen.queryByTestId('world')).toBeNull();
    expect([seen.mounted, seen.gone]).toEqual([1, 1]);
  });

  it('with the shell', () => {
    const { unmount } = render(shell(<OnShow entered="a" />));
    unmount();
    expect([seen.mounted, seen.gone]).toEqual([1, 1]);
  });
});

it('a shell without the stage draws the World where it stands', () => {
  render(shell(<OnShow entered="a" />, { hosted: false }));
  expect(screen.queryByTestId('world-stage-base')).toBeNull();
  expect(screen.queryByTestId('world-place')).toBeNull();
  expect(screen.getByRole('main').contains(screen.getByTestId('world'))).toBe(true);
  expect(screen.getByTestId('composer').textContent).toBe('a');
});
