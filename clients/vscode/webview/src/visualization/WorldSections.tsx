import { useEffect, useState, type ReactNode } from 'react';
import { MenuItem, PopMenu } from '@builderforce/knowledge-graph-view';
import { onHostMessage, post } from '../bridge/bridgeTransport';
import type { LabelBundle } from '../bridge/bridgeTypes';
import { makeT } from '../chat/chatLabels';
import {
  WORLD_ROW_OPEN, WORLD_SECTIONS_ACT, WORLD_SECTIONS_EXPAND, WORLD_SECTIONS_FRAME, WORLD_SECTIONS_WATCH,
  type WorldRowMark, type WorldSection, type WorldSectionAction, type WorldSectionGroupId, type WorldSectionRow, type WorldSectionsFrame,
} from '../../../src/panels/worldSections/protocol';

/** The host's rows for one group, read only while this is mounted. Null until the first answer. */
export function useWorldSections(group: WorldSectionGroupId): WorldSectionsFrame | null {
  const [frame, setFrame] = useState<WorldSectionsFrame | null>(null);
  useEffect(() => {
    const off = onHostMessage<WorldSectionsFrame>(WORLD_SECTIONS_FRAME, (next) => { if (next.group === group) setFrame(next); });
    post(WORLD_SECTIONS_WATCH, { group, on: true });
    return () => { off(); post(WORLD_SECTIONS_WATCH, { group, on: false }); };
  }, [group]);
  return frame;
}

/** Up to this many actions stand beside the row; more fold under one button. */
const INLINE_ACTIONS = 2;
/** The state as a shape, so it never depends on colour. */
const MARK_GLYPH: Readonly<Record<WorldRowMark['tone'], string>> = { running: '●', waiting: '!', failed: '×', done: '✓', people: '●' };

interface ListContext {
  group: WorldSectionGroupId;
  t: ReturnType<typeof makeT>;
}

const expand = ({ group }: ListContext, row: string, open: boolean) => post(WORLD_SECTIONS_EXPAND, { group, row, open });
const act = ({ group }: ListContext, row: string, action: string) => post(WORLD_SECTIONS_ACT, { group, row, action });

function Mark({ mark }: { mark: WorldRowMark }) {
  if (mark.image) return <img className="bf-ws__people" src={mark.image} alt={mark.label} />;
  return <span className="bf-ws__mark" role="img" aria-label={mark.label} title={mark.label} data-tone={mark.tone}>{MARK_GLYPH[mark.tone]}</span>;
}

function Actions({ ctx, row, name, actions }: { ctx: ListContext; row: string; name: string; actions: readonly WorldSectionAction[] }) {
  if (actions.length === 0) return null;
  if (actions.length <= INLINE_ACTIONS) return (
    <span className="bf-ws__actions">{actions.map(({ id, label }) => (
      <button key={id} type="button" className="ds-btn sm" data-action={id} onClick={() => act(ctx, row, id)}>{label}</button>
    ))}</span>
  );
  const menu = ctx.t('world.rowActions', 'Actions for {name}').replace('{name}', () => name);
  return (
    <PopMenu className="bf-ws__more" summaryClassName="" summary="⋯" label={menu} keepMounted>{() => actions.map(({ id, label }) => (
      <MenuItem key={id} onClick={() => act(ctx, row, id)}>{label}</MenuItem>
    ))}</PopMenu>
  );
}

/** The name of a row: what its click does, or (a parent with nothing to open) what shows and hides its rows. */
function RowName({ ctx, row }: { ctx: ListContext; row: WorldSectionRow }) {
  const words = <><span className="bf-ws__label">{row.label}</span>{row.detail ? <small>{row.detail}</small> : null}</>;
  if (row.opens) {
    return <button type="button" className="bf-ws__name" title={row.tooltip} onClick={() => act(ctx, row.id, WORLD_ROW_OPEN)}>{words}</button>;
  }
  if (row.open === undefined) return <span className="bf-ws__name" title={row.tooltip}>{words}</span>;
  return (
    <button type="button" className="bf-ws__name" title={row.tooltip} aria-expanded={row.open} onClick={() => expand(ctx, row.id, !row.open)}>
      <span className="bf-ws__chevron" aria-hidden="true">▸</span>{words}
    </button>
  );
}

function Row({ ctx, row }: { ctx: ListContext; row: WorldSectionRow }) {
  const toggle = ctx.t('world.toggleRow', 'Show or hide {name}').replace('{name}', () => row.label);
  return (
    <li>
      <div className="bf-ws__row" data-row={row.id}>
        {row.opens && row.open !== undefined ? (
          <button type="button" className="bf-ws__toggle" aria-expanded={row.open} aria-label={toggle} onClick={() => expand(ctx, row.id, !row.open)}>
            <span className="bf-ws__chevron" aria-hidden="true">▸</span>
          </button>
        ) : null}
        {row.mark ? <Mark mark={row.mark} /> : null}
        <RowName ctx={ctx} row={row} />
        <Actions ctx={ctx} row={row.id} name={row.label} actions={row.actions} />
      </div>
      {row.open && row.rows?.length ? <Rows ctx={ctx} rows={row.rows} /> : null}
    </li>
  );
}

function Rows({ ctx, rows }: { ctx: ListContext; rows: readonly WorldSectionRow[] }) {
  return <ul className="bf-ws__rows">{rows.map((row) => <Row key={row.id} ctx={ctx} row={row} />)}</ul>;
}

function Section({ ctx, section }: { ctx: ListContext; section: WorldSection }) {
  const { id, label, open } = section;
  return (
    <section className="bf-ws__section" aria-label={label} data-section={id}>
      <div className="bf-ws__head">
        <h3>{open === undefined ? label : (
          <button type="button" aria-expanded={open} onClick={() => expand(ctx, id, !open)}>
            <span className="bf-ws__chevron" aria-hidden="true">▸</span>{label}
          </button>
        )}</h3>
        {section.detail ? <small>{section.detail}</small> : null}
        <Actions ctx={ctx} row={id} name={label} actions={section.actions} />
      </div>
      {section.loading ? <Loading t={ctx.t} /> : null}
      {open && section.rows.length ? <Rows ctx={ctx} rows={section.rows} /> : null}
    </section>
  );
}

const Loading = ({ t }: Pick<ListContext, 't'>) => <p className="aw-empty" role="status">{t('world.loading', 'Loading…')}</p>;

/** Lists the host draws from its own providers: every row opens and acts through the host ({@link useWorldSections}). */
export function WorldSectionList({ group, frame, labels, empty }: {
  group: WorldSectionGroupId; frame: WorldSectionsFrame | null; labels: LabelBundle;
  /** Shown when the host has no list for this group now. */
  empty?: ReactNode;
}) {
  const ctx: ListContext = { group, t: makeT(labels) };
  if (!frame) return <Loading t={ctx.t} />;
  if (frame.sections.length === 0) return empty ? <p className="aw-empty">{empty}</p> : null;
  return <div className="bf-ws" data-testid={`world-sections-${group}`}>{frame.sections.map((section) => <Section key={section.id} ctx={ctx} section={section} />)}</div>;
}

/** A group's lists, read while they are on screen. */
export function WorldSections({ group, labels, empty }: { group: WorldSectionGroupId; labels: LabelBundle; empty?: ReactNode }) {
  return <WorldSectionList group={group} frame={useWorldSections(group)} labels={labels} empty={empty} />;
}
