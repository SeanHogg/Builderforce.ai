/** The Reviews panel's tabs: the shared icon row, with a badge that counts what is behind a tab. */

import { IconBar, type IconName } from '@builderforce/design-system/react';
import type { KnowledgeGraphLabels } from '../../labels';
import { cssVar, type ThemeTone } from '../../scene/themeColors';
import { TYPE } from '../ui/type';
import { REVIEWS_TABS, type ReviewsTab } from './useReviewsTab';

export interface TabBadge { count: number; tone?: ThemeTone }

export interface ReviewsTabsProps {
    labels: KnowledgeGraphLabels;
    tab: ReviewsTab;
    onTab(tab: ReviewsTab): void;
    /** A count beside a tab's name (Runs: how many; Server: how many files are not stored, amber). Absent or 0 ⇒ none. */
    badges?: Partial<Record<ReviewsTab, TabBadge>>;
    /** The id of the panel the open tab controls. */
    panelId: string;
}

export const tabId = (panelId: string, tab: ReviewsTab): string => `${panelId}-tab-${tab}`;

const ICONS: Record<ReviewsTab, IconName> = { review: 'review', runs: 'clock', server: 'database', diagnostics: 'diagnostics' };

export function ReviewsTabs({ labels, tab, onTab, badges = {}, panelId }: ReviewsTabsProps) {
    const r = labels.surface.run.review;
    const names: Record<ReviewsTab, string> = { review: r.tabReview, runs: r.tabRuns, server: r.tabServer, diagnostics: r.tabDiagnostics };
    const badgeOf = (id: ReviewsTab) => {
        const badge = badges[id];
        if (!badge || badge.count <= 0) return undefined;
        return <span data-testid={`kg-tab-badge-${id}`} style={{ ...TYPE.tag, padding: '1px 6px', borderRadius: 999, color: cssVar('text'), background: cssVar(badge.tone === 'cycle' ? 'warnBg' : 'plane') }}>{badge.count.toLocaleString()}</span>;
    };
    return (
        <IconBar
            label={r.tabsLabel} value={tab} onPick={(id) => onTab(id as ReviewsTab)}
            items={REVIEWS_TABS.map((id) => ({ id, label: names[id], icon: ICONS[id], badge: badgeOf(id), domId: tabId(panelId, id), controls: panelId }))}
        />
    );
}
