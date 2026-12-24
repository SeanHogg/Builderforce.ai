/**
 * Catalog surfaces (Skills, Personas, Prompts, Models) decomposed into pinnable
 * widgets — the rollout of the "insights everywhere" standard onto the catalog
 * pages that previously showed their engagement metrics (installs, likes, usage,
 * ratings) only as TEXT badges.
 *
 * Each card reads its catalog list through a shared, deduped source
 * ({@link useSharedSource} → one request per catalog regardless of how many of
 * its widgets are pinned), renders ONLY its body via the shared chart primitives,
 * and drills back to its source page. Mirrors coreWidgets.tsx / aiImpactWidgets.tsx.
 */

import { GroupedDonut, rankedCard, topBars } from './chartCards';
import { useTranslations } from 'next-intl';
import {
  listMarketplaceSkills,
  marketplaceStats,
  personasApi,
  promptLibraryApi,
  type ArtifactStats,
  type PromptSummary,
  type PublicPersona,
} from '@/lib/builderforceApi';
import { getModelCatalog, type ModelRecord } from '@/lib/modelCatalog';
import { listAgents } from '@/lib/api';
import type { PublishedAgent } from '@/lib/types';
import { toolsApi } from '@/lib/builderforceApi';
import type { ToolSummary } from '@/lib/tools';
import { useSharedSource } from '@/lib/widgets/sharedSource';
import { WidgetMuted as Muted } from '@/components/widgets/widgetBody';
import type { ComponentSurfaceProps, ComponentDef, ComponentDrill } from '@/lib/components/types';
import { GaugeChart } from '@/components/charts/GaugeChart';
import { colorAt } from '@/components/charts/chartColors';

// ── Shared, deduped catalog reads (one request per catalog) ────────────────────

interface SkillStat { slug: string; name: string; category: string | null; installs: number; likes: number; }

/** Marketplace skills joined with their like/install stats (two-step, one shared read). */
function useSkills() {
  return useSharedSource<SkillStat[]>('catalog:skills', async () => {
    const { skills } = await listMarketplaceSkills({ limit: 100 });
    const slugs = skills.map((s) => s.slug);
    const stats: Record<string, ArtifactStats> = slugs.length
      ? await marketplaceStats.getStats('skill', slugs).catch(() => ({} as Record<string, ArtifactStats>))
      : {};
    return skills.map((s) => ({
      slug: s.slug,
      name: s.name,
      category: s.category ?? null,
      installs: stats[s.slug]?.installs ?? 0,
      likes: stats[s.slug]?.likes ?? 0,
    }));
  });
}

function usePersonas() {
  return useSharedSource<PublicPersona[]>('catalog:personas', () => personasApi.listPublic());
}

function usePrompts() {
  return useSharedSource<PromptSummary[]>('catalog:prompts', () => promptLibraryApi.browsePublic({ sort: 'popular', limit: 50 }));
}

function useModels() {
  return useSharedSource<ModelRecord[]>('catalog:models', () => getModelCatalog());
}

function useMarketplaceAgents() {
  return useSharedSource<PublishedAgent[]>('catalog:mkt-agents', () => listAgents());
}

function useTools() {
  return useSharedSource<ToolSummary[]>('catalog:tools', () => toolsApi.list());
}

// ── Helpers ────────────────────────────────────────────────────────────────────

// ── Skills (group: 'skills') ───────────────────────────────────────────────────

const SkillsTopInstallsCard = rankedCard(useSkills, {
  empty: 'catalog.noInstalls', title: 'title.catalogSkillsTopInstalls',
  bars: data => topBars(data, (s) => s.installs, (s) => s.name, (s) => s.slug),
});

function SkillsByCategoryCard(_props: ComponentSurfaceProps) {
  const t = useTranslations('components');
  return <GroupedDonut source={useSkills()} empty="catalog.noData" titleKey="title.catalogSkillsByCategory" center="catalog.skills"
    group={row => row.category || t('catalog.uncategorized')} ordered />;
}

// ── Personas (group: 'personas') ───────────────────────────────────────────────

const PersonasTopInstallsCard = rankedCard(usePersonas, {
  empty: 'catalog.noInstalls', title: 'title.catalogPersonasTopInstalls',
  bars: data => topBars(data, (p) => p.installCount ?? 0, (p) => p.name, (p) => p.slug),
});

// ── Prompts (group: 'prompts') ─────────────────────────────────────────────────

const PromptsMostUsedCard = rankedCard(usePrompts, {
  empty: 'catalog.noUsage', title: 'title.catalogPromptsMostUsed',
  bars: data => topBars(data, (p) => p.usageCount, (p) => p.title, (p) => p.slug),
});

const PromptsTopRatedCard = rankedCard(usePrompts, {
  empty: 'catalog.noRatings', title: 'title.catalogPromptsTopRated',
  bars: data => topBars(data, (p) => p.starCount, (p) => p.title, (p) => p.slug),
});

// ── Models (group: 'models') ───────────────────────────────────────────────────

function ModelsByProviderCard(_props: ComponentSurfaceProps) {
  const t = useTranslations('components');
  return <GroupedDonut source={useModels()} empty="catalog.noData" titleKey="title.catalogModelsByProvider" center="catalog.models"
    group={row => row.provider || t('catalog.unknownProvider')} />;
}

// ── Marketplace (group: 'marketplace') ─────────────────────────────────────────

/** Top marketplace agents by cumulative hires. */
const MarketplaceTopHiredCard = rankedCard(useMarketplaceAgents, {
  empty: 'catalog.noHires', title: 'title.catalogMarketplaceTopHired',
  bars: data => topBars(data, (a) => a.hire_count ?? 0, (a) => a.name, (a) => a.id),
});

/** Best-evaluated marketplace agent (0-100 gauge from the AI eval score). */
function MarketplaceTopEvalCard(_props: ComponentSurfaceProps) {
  const t = useTranslations('components');
  const { data, error } = useMarketplaceAgents();
  if (error) return <Muted>{error}</Muted>;
  if (!data) return <Muted>{t('loading')}</Muted>;
  const scored = data
    .map((a) => ({ name: a.name, score: a.evalScore ?? a.eval_score ?? null }))
    .filter((a): a is { name: string; score: number } => a.score != null);
  if (!scored.length) return <Muted>{t('catalog.noEval')}</Muted>;
  const best = scored.sort((a, b) => b.score - a.score)[0];
  const pct = Math.round(best.score * 100);
  return (
    <GaugeChart
      value={pct}
      min={0}
      max={100}
      color={colorAt(2)}
      centerValue={`${pct}`}
      centerLabel={best.name}
      ariaLabel={t('title.catalogMarketplaceTopEval')}
    />
  );
}

// ── Tools (group: 'tools') ─────────────────────────────────────────────────────

/** Diagnostics & tools split by category — catalog composition at a glance. */
function ToolsByCategoryCard(_props: ComponentSurfaceProps) {
  const t = useTranslations('components');
  return <GroupedDonut source={useTools()} empty="catalog.noData" titleKey="title.catalogToolsByCategory" center="catalog.tools"
    group={row => row.category} label={k => t(`catalog.toolCat.${k}`)} />;
}

// ── Registry ─────────────────────────────────────────────────────────────────

const SKILLS_DRILL: ComponentDrill = { kind: 'route', href: '/skills' };
const PERSONAS_DRILL: ComponentDrill = { kind: 'route', href: '/personas' };
const PROMPTS_DRILL: ComponentDrill = { kind: 'route', href: '/prompts' };
const MODELS_DRILL: ComponentDrill = { kind: 'route', href: '/marketplace?category=models' };
const MARKETPLACE_DRILL: ComponentDrill = { kind: 'route', href: '/marketplace' };
const TOOLS_DRILL: ComponentDrill = { kind: 'route', href: '/tools' };

export const CATALOG_COMPONENTS: ComponentDef[] = [
  // ── Skills (`/skills`) ──
  { id: 'catalog.skills-top-installs', group: 'skills', titleKey: 'catalogSkillsTopInstalls', size: 'md', Surface: SkillsTopInstallsCard, drill: SKILLS_DRILL },
  { id: 'catalog.skills-by-category', group: 'skills', titleKey: 'catalogSkillsByCategory', size: 'md', Surface: SkillsByCategoryCard, drill: SKILLS_DRILL },

  // ── Personas (`/personas`) ──
  { id: 'catalog.personas-top-installs', group: 'personas', titleKey: 'catalogPersonasTopInstalls', size: 'md', Surface: PersonasTopInstallsCard, drill: PERSONAS_DRILL },

  // ── Prompts (`/prompts`) ──
  { id: 'catalog.prompts-most-used', group: 'prompts', titleKey: 'catalogPromptsMostUsed', size: 'md', Surface: PromptsMostUsedCard, drill: PROMPTS_DRILL },
  { id: 'catalog.prompts-top-rated', group: 'prompts', titleKey: 'catalogPromptsTopRated', size: 'md', Surface: PromptsTopRatedCard, drill: PROMPTS_DRILL },

  // ── Models (`/models`) ──
  { id: 'catalog.models-by-provider', group: 'models', titleKey: 'catalogModelsByProvider', size: 'md', Surface: ModelsByProviderCard, drill: MODELS_DRILL },

  // ── Marketplace (`/marketplace`) ──
  { id: 'catalog.marketplace-top-hired', group: 'marketplace', titleKey: 'catalogMarketplaceTopHired', size: 'md', Surface: MarketplaceTopHiredCard, drill: MARKETPLACE_DRILL },
  { id: 'catalog.marketplace-top-eval', group: 'marketplace', titleKey: 'catalogMarketplaceTopEval', size: 'sm', Surface: MarketplaceTopEvalCard, drill: MARKETPLACE_DRILL },

  // ── Tools (`/tools`) ──
  { id: 'catalog.tools-by-category', group: 'tools', titleKey: 'catalogToolsByCategory', size: 'md', Surface: ToolsByCategoryCard, drill: TOOLS_DRILL },
];
