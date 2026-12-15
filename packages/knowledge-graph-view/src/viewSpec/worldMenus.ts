/** The header's menu tables (the mockup's MORE_ITEMS and STAGES). Adding an item is one entry here and its copy. */
import type { IconName } from '@builderforce/design-system/react';
import type { AgentWorldCopy, FullView } from './agentWorldTypes';
import type { NavAction } from './worldGraph';

/** What a More item can reach. The shell builds it; items never touch state directly. */
export interface MenuContext {
    openFull(view: FullView): void;
    focusSearch(): void;
    /** The knowledge view's site action ('review'), when a stage is published. */
    act: ((id: string) => void) | undefined;
    setFlat: ((flat: boolean) => void) | undefined;
    nav: ((action: NavAction) => void) | undefined;
    /** The host's handler for items the shell cannot run (theme, review everything). */
    host: ((id: string) => void) | undefined;
    /** Says an item has nothing to run here (no host, no stage). */
    notWired(label: string): void;
}

export interface MoreItem {
    id: string;
    icon: IconName;
    labelKey: keyof AgentWorldCopy;
    run(ctx: MenuContext, label: string): void;
}

const orSay = (fn: (() => void) | undefined, ctx: MenuContext, label: string) => (fn ? fn() : ctx.notWired(label));

/**
 * The More menu, in the mockup's order. No Run and no Publish: they belong to the object that is open. The mockup's
 * review switches ("Host (demo)", "Site state (demo)", "Fail an upload") are not product controls and are left out.
 */
export const MORE_ITEMS: readonly MoreItem[] = [
    { id: 'whatsWhere', icon: 'compass', labelKey: 'whatsWhere', run: ctx => ctx.openFull('whatsWhere') },
    { id: 'search', icon: 'search', labelKey: 'search', run: ctx => ctx.focusSearch() },
    { id: 'review', icon: 'review', labelKey: 'review', run: (ctx, label) => orSay(ctx.act && (() => ctx.act!('review')), ctx, label) },
    { id: 'reviewAll', icon: 'refresh', labelKey: 'reviewAll', run: (ctx, label) => orSay(ctx.host && (() => ctx.host!('reviewAll')), ctx, label) },
    { id: 'connect', icon: 'link', labelKey: 'connectAgent', run: ctx => ctx.openFull('connect') },
    { id: 'designDoc', icon: 'document', labelKey: 'designDoc', run: ctx => ctx.openFull('designDoc') },
    { id: 'theme', icon: 'sun', labelKey: 'theme', run: (ctx, label) => orSay(ctx.host && (() => ctx.host!('theme')), ctx, label) },
    { id: 'flat', icon: 'minimap', labelKey: 'flatMap', run: (ctx, label) => orSay(ctx.setFlat && (() => ctx.setFlat!(true)), ctx, label) },
    { id: '3d', icon: 'three-d', labelKey: 'threeD', run: (ctx, label) => orSay(ctx.setFlat && (() => ctx.setFlat!(false)), ctx, label) },
    { id: 'fit', icon: 'fit-view', labelKey: 'fit', run: (ctx, label) => orSay(ctx.nav && (() => ctx.nav!('reset')), ctx, label) },
];

export interface DefaultStage {
    id: 'idea' | 'make' | 'run' | 'measure' | 'reach';
    icon: IconName;
    labelKey: keyof AgentWorldCopy;
    descKey: keyof AgentWorldCopy;
}

/** The methodology strip when the host passes none (mockup §13): each flies to its place. */
export const DEFAULT_STAGES: readonly DefaultStage[] = [
    { id: 'idea', icon: 'sparkles', labelKey: 'stageIdea', descKey: 'stageIdeaDesc' },
    { id: 'make', icon: 'tools', labelKey: 'stageMake', descKey: 'stageMakeDesc' },
    { id: 'run', icon: 'play', labelKey: 'stageRun', descKey: 'stageRunDesc' },
    { id: 'measure', icon: 'insights', labelKey: 'stageMeasure', descKey: 'stageMeasureDesc' },
    { id: 'reach', icon: 'megaphone', labelKey: 'stageReach', descKey: 'stageReachDesc' },
];
