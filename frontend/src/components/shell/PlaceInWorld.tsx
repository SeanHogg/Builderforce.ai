/**
 * A page of the workbench, open in the World's ONE left panel (docs/specs/agent-world-systems.md §5.2). The route still renders it,
 * unchanged: this keeps it in an element of its own and hands the World its name, its building and that element (`placeOverWorld`),
 * and the World's shell draws the panel round it (`PlacePanel`). Until the World has a place for it, the page stands where the World
 * will be, so it is never waited for.
 */
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { WorldPlaceView } from '@builderforce/knowledge-graph-view';
import { usePublishPlaceView } from '@/lib/canvas/placeOverWorld';
import type { ActivePlace as ActivePlaceModel } from '@/lib/navPlaces';
import { useOwnReferenceRail, useReferenceChrome, useReferenceSelect } from '@/lib/referenceChrome';
import { ActivePlace } from './ActivePlace';
import { ReferenceIndex } from './ReferenceIndex';
import { ShellIndex } from './ShellIndex';
import { usePageSlot } from './usePageSlot';
import { referenceAt, usePlaceView } from './usePlaceView';

/** Draws nothing: the panel is the World's. It stands in the `?tab=` reader's boundary, which the page itself must not wait for. */
function PlaceView({ active, world, pageSlot }: { active: ActivePlaceModel; world: string; pageSlot: WorldPlaceView['pageSlot'] }) {
  usePublishPlaceView(usePlaceView(active, world, pageSlot));
  return null;
}

/** The page under its place's section and view rows, beside the index of its own sections where it has one. */
function PlacePage({ children }: { children: ReactNode }) {
  const t = useTranslations('referencePanel.section');
  const reference = referenceAt(usePathname() ?? '');
  const published = useReferenceChrome();
  const select = useReferenceSelect() ?? undefined;
  const sections = published?.sections?.length ? published.sections : undefined;
  // Only an index that chooses stands for the page's own tabs; a list of anchors stands for nothing in it.
  useOwnReferenceRail(sections !== undefined && select !== undefined);
  return (
    <div className="slide-panel-body-row">
      {sections && <div className="slide-panel-index"><ReferenceIndex sections={sections} label={t('label')} activeId={published?.activeId} onSelect={select} /></div>}
      <div className="ui-panel-body">
        {/* The page is laid out for the panel, not the window (`.panel-body`); a reference page brings its own bands and gutters. */}
        <div className={reference ? 'panel-body ref-panel-body' : 'panel-body'}>
          <ShellIndex />
          {children}
        </div>
      </div>
    </div>
  );
}

export function PlaceInWorld({ world, children }: { world: string; children: ReactNode }) {
  const { base, element, place } = usePageSlot();
  return <>
    <div ref={base} className="place-page-base" data-testid="place-page-base" />
    {element && <>
      <ActivePlace>{(active) => <PlaceView active={active} world={world} pageSlot={place} />}</ActivePlace>
      {createPortal(<PlacePage>{children}</PlacePage>, element)}
    </>}
  </>;
}
