import { SCAN_ROW } from '@builderforce/agent-tools/prefetch';
import { labelKeyPath } from '@/lib/brain/usePrefetchLabels';
import { WORKSPACE_VIEWS } from '@/lib/workspaceViews';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DEFAULT_TIMELINE_LABELS } from '@seanhogg/builderforce-brain-ui';
import { describe, it, expect } from 'vitest';
import { createTranslator } from 'next-intl';
import { PROJECT_TYPES } from '@builderforce/ide-templates/project-types';
import en from './messages/en.json';
import zh from './messages/zh.json';
import es from './messages/es.json';
import fr from './messages/fr.json';
import de from './messages/de.json';
import { DIAGRAM_IDS } from '../../../packages/knowledge-graph-view/src/surface/diagrams/catalog';
import { VIEWPOINT_LABELS } from '../../../packages/knowledge-graph-view/src/stage/host/DiagramPicker';
import { DEFAULT_RUN_DELTA_HISTORY_LABELS, RUN_DELTA_HISTORY_NAMESPACE } from '../../../packages/knowledge-graph-view/src/delta/history/historyLabels';
import { DEFAULT_WORLD_LABELS } from '@builderforce/agent-world';
import { CONNECT_HOSTS } from '../../../packages/knowledge-graph-view/src/viewSpec/connectHosts';
import { AGENT_WORLD_COPY_EN } from '../../../packages/knowledge-graph-view/src/viewSpec/agentWorldCopy';
import { LOCALES, DEFAULT_LOCALE, type Locale } from './config';

import {
  STALL_CAUSES,
  PROVIDER_PROBE_STATES,
  PARTNER_TRACK_KEYS,
  PARTNER_BENEFIT_KEYS,
  PARTNER_AUDIENCE_KEYS,
} from '@/lib/builderforceApi';
import { CAMPAIGN_BLOCKERS } from '@/lib/growthApi';
import { ENVIRONMENT_TIERS } from '@seanhogg/builderforce-webcontainers-core/manifest';
import { SERVICE_GROUPS, SERVICE_TONE, actionLabelKey, type ServiceAction } from '@/lib/environments/serviceDisplay';
import { LOG_SOURCES } from '@/lib/environments/logFilter';
import { ENVIRONMENT_LIST_TAB_IDS, ENVIRONMENT_TAB_IDS } from '@/components/environments/environmentTabs';
import type { RunSessionTargetId } from '@/lib/runTarget/runTarget';
import { DEPLOY_RUN_STATES } from '@/lib/siteApi';
import { HEALTH_SIGNALS } from '@/lib/pm/portfolioHealth';
import { CREATION_TEMPLATES } from '@/lib/templates/creationTemplates';
import {
  NAV_GROUPS,
  FOR_HIRE_NAV_GROUPS,
  FREELANCER_NAV_GROUPS,
  SALES_NAV_GROUPS,
  STAGES,
  bottomNavFor
} from '@/lib/navGroups';
import {
  FOOTER_COLUMNS,
  LEARN_COLUMNS,
  PRODUCT_COLUMNS,
  PRODUCT_STAGES,
  productFacesFor,
  PUBLIC_DESTINATIONS,
  destTaglineKey,
  destTitleKey
} from '@/lib/publicDestinations';
import { COMPARE_ARENAS, COMPARE_PILLAR_ICONS, compareLeafGaps } from '@/lib/content/compare';
import { EVERMIND, QUOTABLE_IDS } from '@/lib/content/brand';
import { AUTH_PANELS, authPanelKey, type AuthPanelId } from '@/lib/content/auth';
import { contentKey } from '@/lib/content/copy';
import { FAQ_SETS, FAQ_SET_SIZES, faqKey } from '@/lib/content/faq';
import {
  AGENT_CAPABILITIES,
  INTEGRATION_CAPABILITY_PROOF,
  PREREQUISITE_IDS,
  PRODUCT_CAPABILITY_OPERATIONS,
  PRODUCT_SECTIONS,
  WORKFLOW_PROOF_DEMOS,
  operationsKey,
  prerequisiteKey,
} from '@/lib/content/product';
import { DEFINED_TERM_IDS, SEO_INTEGRATIONS, integrationKey } from '@/lib/content/seo';
import { FAMILIES, FAMILY_IDS, kindLabelKey } from '@/lib/marketplaceFamilies';
import { BLOG_TOPICS } from '@/lib/blogTopics';
import { METHOD_STEPS, PROOF_FORMS, methodStepKey, proofFormKey } from '@/lib/methodology';
import { destinationPitchKey, routeMarketingCatalogKeys, teaserDestinationIds } from '@/lib/routeMarketing';
import { llmCourseCatalogKeys } from '@/lib/courseLms';
import { RESUME_TEMPLATES } from '@/lib/canvasResume';
import { CANVAS_SESSION_ACTIONS } from '@/lib/canvasSessionActions';
import { OUTCOME_METRIC_FAMILY_ORDER, OUTCOME_METRIC_MESSAGE_KEYS } from '@/lib/outcomeMetrics';
import { AGENT_RUN_STATES, TRACE_CATEGORIES } from '@/lib/canvas/agentRunState';
import { AGENT_RUN_CONTROL_TOOLS } from '@/lib/canvas/agentRunControl';
import { AGENT_BUDGET_KEYS, MANIFEST_AGENT_DECLARATION_FIELDS } from '@/lib/canvas/manifestAgents';
import { canvasComposerClarifiers } from '@/lib/canvasComposerIntents';
import { AGENT_DRAFT_TRIGGER_KINDS, type AgentDraftRoleKind } from '@builderforce/creation-canvas-contract';

import { listComponents } from '@/components/widgets/registry';
import { AI_INSIGHT_PANELS } from '@/components/insights/aiInsightPanels';
import { DELIVERY_PANELS } from '@/components/insights/deliveryPanels';
import { DEVEX_PANELS } from '@/components/insights/devexPanels';
import { FINANCE_PANELS } from '@/components/insights/finance/financePanels';

/** Both mega-menus' columns — every one needs a heading, every row in one needs
 *  a tagline. */
const MENU_COLUMNS = [...PRODUCT_COLUMNS, ...LEARN_COLUMNS];

/**
 * Catalog guard for the five message files.
 *
 * Two failure modes had no test and both render the same way in the product —
 * as the raw dotted key, in the middle of the UI:
 *
 *  1. A key added to `en.json` and not to the other four. The localize-in-the-
 *     same-pass rule says every string ships translated; nothing enforced it.
 *  2. A message whose ICU syntax is malformed (an unclosed `{`, a plural with no
 *     `other` arm). next-intl swallows the format error and falls back to the key,
 *     so a broken message looks exactly like a missing one and passes every other
 *     test in the suite.
 *
 * This asserts BOTH across every catalog: identical key sets, and every message
 * actually formatting to something that is not its own key.
 */

const CATALOGS: Record<Locale, Record<string, unknown>> = { en, zh, es, fr, de } as never;

it.each(LOCALES)('resolves every run-delta history label in %s', (locale) => {
  const t = createTranslator({ locale, messages: CATALOGS[locale] });
  for (const { path } of leaves({ ...DEFAULT_RUN_DELTA_HISTORY_LABELS })) {
    expect(t.has(`${RUN_DELTA_HISTORY_NAMESPACE}.${path}` as never)).toBe(true);
  }
});

// The Agent World (`components/workforce/AgentWorldView`) is handed `agentWorld` whole (`t.raw`) and fills its own
// `{name}` placeholders, so every label must exist in every locale with exactly the English placeholders.
it.each(LOCALES)('resolves every Agent World label in %s, with its placeholders', (locale) => {
  const catalog = (CATALOGS[locale] as unknown as { agentWorld: Record<string, unknown> }).agentWorld;
  const translated = new Map(leaves(catalog).map(({ path, message }) => [path, message]));
  const names = (message: string) => [...message.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
  for (const { path, message } of leaves({ ...DEFAULT_WORLD_LABELS })) {
    expect(translated.get(path), `agentWorld.${path}`).toBeTruthy();
    expect(names(translated.get(path) ?? ''), `agentWorld.${path}`).toEqual(names(message));
  }
});

// The Agent World shell (`useAgentWorldCopy`) reads `agentWorldShell` key by key: every shell text in every locale, with
// exactly the English placeholders, and no key the shell no longer has.
it.each(LOCALES)('resolves every Agent World shell text in %s, with its placeholders, and nothing extra', (locale) => {
  const catalog = (CATALOGS[locale] as unknown as { agentWorldShell: Record<string, string> }).agentWorldShell;
  const names = (message: string) => [...message.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
  for (const [key, message] of Object.entries(AGENT_WORLD_COPY_EN)) {
    expect(catalog[key], `agentWorldShell.${key}`).toBeTruthy();
    expect(names(catalog[key] ?? ''), `agentWorldShell.${key}`).toEqual(names(message));
  }
  for (const host of CONNECT_HOSTS) {
    for (const key of [host.titleKey, host.tagKey, host.detailKey]) expect(catalog[key], key).toBeTruthy();
  }
  expect(Object.keys(catalog).filter((key) => !(key in AGENT_WORLD_COPY_EN))).toEqual([]);
});

it.each(LOCALES)('resolves canvas project starters in %s', (locale) => {
  const t = createTranslator({ locale, messages: CATALOGS[locale] });
  for (const type of PROJECT_TYPES.filter(({ canvasStarter }) => canvasStarter)) {
    expect(t.has(type.labelKey as never)).toBe(true);
    expect(t.has(type.descriptionKey as never)).toBe(true);
  }
});

type Leaf = { path: string; message: string };

/** Flatten a catalog to dotted leaf paths, ignoring non-string leaves. */
function leaves(obj: Record<string, unknown>, prefix = ''): Leaf[] {
  return Object.entries(obj).flatMap(([k, v]) => {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) return leaves(v as Record<string, unknown>, path);
    return typeof v === 'string' ? [{ path, message: v }] : [];
  });
}

/**
 * The arguments a SPECIFIC message needs, read off its own placeholders.
 *
 * A generic catch-all bag does not work — next-intl throws on a missing argument,
 * so a message's values have to be derived from the message itself. Every argument
 * gets the number 2: valid for plain interpolation and for `plural`/`selectordinal`
 * alike (a `select` with no matching arm falls back to its `other`).
 */
function argsFor(message: string): Record<string, number> {
  const args: Record<string, number> = {};
  for (const [, name] of message.matchAll(/\{\s*(\w+)\s*[,}]/g)) args[name] = 2;
  return args;
}

/** Rich messages carry `<tag>` markup and must be formatted through `t.rich`. */
const hasTags = (message: string): boolean => /<[a-zA-Z]\w*>/.test(message);

const QUICK_START_KEYS = [
  'sectionTitle',
  'modeOneliner',
  'modeHackable',
  'change',
  'beta',
  'copyCommandAria',
  'macosTagline',
  'macosSubtitle',
  'macosDownload',
  'macosMeta',
  'note',
  // regression: the shell-comment lines are localized now, not hard-coded in QuickStart.tsx (2026-12-16)
  'commentOnelinerStable',
  'commentOnelinerBeta',
  'commentInstallStable',
  'commentInstallBeta',
  'commentOnboardStable',
  'commentOnboardBeta',
  'commentHackableInstaller',
  'commentHackablePnpm',
  'commentHackableBuilt',
] as const;

const CREATION_CANVAS_TOUR_CONTROL_KEYS = [
  'back',
  'next',
  'startCreating',
  'tourCancel',
  'tourClose',
] as const;

/** Tag handlers for `t.rich` — every tag renders its chunks unchanged. */
const tagsFor = (message: string): Record<string, (chunks: unknown) => unknown> =>
  Object.fromEntries(
    [...message.matchAll(/<([a-zA-Z]\w*)>/g)].map(([, tag]) => [tag, (chunks: unknown) => chunks]),
  );

describe('message catalogs', () => {
  it('labels every Visualizer diagram in all supported locales', () => {
    for (const messages of [en, de, es, fr, zh]) {
      for (const id of DIAGRAM_IDS) expect(messages.knowledgeGraph.surface.code[id]?.trim(), id).toBeTruthy();
      for (const key of Object.values(VIEWPOINT_LABELS)) expect(messages.knowledgeGraph.surface.code[key]?.trim(), key).toBeTruthy();
    }
  });
  const enPaths = leaves(en as Record<string, unknown>).map((l) => l.path);

  /**
   * THE THIRD FAILURE MODE, and the one that hid the longest: a per-locale BUNDLE
   * merged in as a single value.
   *
   *   "unstaffed": { "en": "{count} unstaffed", "zh": "…", "es": "…", … }
   *
   * written into all five catalogs instead of split across them. Every catalog then
   * holds an object where next-intl wants a message, so it renders the dotted path —
   * in all five languages at once, which is why it does not look like a translation
   * gap. Thirty messages shipped that way before this test existed; `leaves()` above
   * skips non-string leaves, so neither the parity check nor the ICU check could see
   * any of them. The shape is unmistakable and no real namespace shares it: a node
   * whose keys are ALL locale codes and whose values are all strings.
   */
  it.each(LOCALES)('%s has no per-locale bundle left as a message value', (locale) => {
    const localeKeys = new Set<string>(LOCALES);
    const bundles: string[] = [];
    const walk = (node: Record<string, unknown>, prefix: string): void => {
      const keys = Object.keys(node);
      if (keys.length > 0 && keys.every((key) => localeKeys.has(key)) && keys.every((key) => typeof node[key] === 'string')) {
        bundles.push(prefix);
        return;
      }
      for (const [key, value] of Object.entries(node)) {
        if (value && typeof value === 'object' && !Array.isArray(value)) walk(value as Record<string, unknown>, prefix ? `${prefix}.${key}` : key);
      }
    };
    walk(CATALOGS[locale], '');
    expect(bundles).toEqual([]);
  });

  /**
   * THE FOURTH FAILURE MODE: a leaf whose TYPE is wrong.
   *
   * `leaves()` above silently skips anything that is not a string, and the parity
   * and ICU checks both read from it — so a message authored as a number, a boolean
   * or `null` is invisible to every other assertion in this file and renders as the
   * dotted key in front of a user. Arrays ARE legitimate (`t.raw` reads them), but
   * only as a matched pair: an array leaf that is 6 long in `en` and 5 in `de` is a
   * translation gap the key-set check cannot see, because the KEY is present.
   *
   * So: no scalar leaf may be anything but a string, and every array leaf must have
   * the same structural shape in all five catalogs.
   */
  const shapeOf = (value: unknown): unknown => {
    if (typeof value === 'string') return 'string';
    if (Array.isArray(value)) return value.map(shapeOf);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, shapeOf(v)]));
    }
    return typeof value;
  };

  /** Every non-object leaf, as `path → what it actually is`. */
  const typedLeaves = (node: Record<string, unknown>, prefix = ''): Array<[string, unknown]> =>
    Object.entries(node).flatMap(([key, value]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        return typedLeaves(value as Record<string, unknown>, path);
      }
      return [[path, value] as [string, unknown]];
    });

  it.each(LOCALES)('%s has no leaf that is neither a string nor an array', (locale) => {
    const wrong = typedLeaves(CATALOGS[locale])
      .filter(([, value]) => typeof value !== 'string' && !Array.isArray(value))
      .map(([path, value]) => `${path}: ${value === null ? 'null' : typeof value}`);
    expect(wrong).toEqual([]);
  });

  it.each(LOCALES.filter((locale) => locale !== DEFAULT_LOCALE))(
    '%s array leaves match the shape of the default catalog',
    (locale) => {
      const reference = new Map(
        typedLeaves(CATALOGS[DEFAULT_LOCALE])
          .filter(([, value]) => Array.isArray(value))
          .map(([path, value]) => [path, JSON.stringify(shapeOf(value))]),
      );
      const drifted = typedLeaves(CATALOGS[locale])
        .filter(([, value]) => Array.isArray(value))
        .filter(([path, value]) => reference.has(path) && reference.get(path) !== JSON.stringify(shapeOf(value)))
        .map(([path]) => path);
      expect(drifted).toEqual([]);
    },
  );

  it.each(LOCALES)('%s has every QuickStart message', (locale) => {
    const quickStart = CATALOGS[locale].quickStart as Record<string, unknown> | undefined;
    expect(quickStart).toBeDefined();
    expect(Object.keys(quickStart ?? {}).sort()).toEqual([...QUICK_START_KEYS].sort());
  });

  /**
   * The partner-program vocabularies (PRD 24 §6 Phase C).
   *
   * The server sends KEYS — `programs.benefit.featuredPlacement` — and this page
   * renders whatever it is sent, so a key nobody translated appears in the middle
   * of a partner-facing page as its own dotted name. These three lists are the
   * frontend half of a contract whose other half is the API's
   * `partnerPrograms.test.ts`; between them they assert agreement over the WHOLE
   * domain, which is what CONTRIBUTING §1 asks for when two components genuinely
   * cannot be merged into one.
   */
  it.each(LOCALES)('%s labels every partner track, audience and benefit', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale] });
    const unresolved = (key: string) => t(key as never) === key;
    const missing = [
      ...PARTNER_TRACK_KEYS.map((k) => `developerPortal.programs.track.${k}`),
      ...PARTNER_AUDIENCE_KEYS.map((k) => `developerPortal.programs.audience.${k}`),
      ...PARTNER_BENEFIT_KEYS.map((k) => `developerPortal.programs.benefit.${k}`),
    ].filter(unresolved);
    expect(missing).toEqual([]);
  });

  /**
   * An install's subscription state is rendered the same way, from the same kind
   * of server-sent value, with the same failure mode.
   */
  it.each(LOCALES)('%s labels every install subscription state', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale] });
    const missing = ['active', 'past_due', 'cancelled'].filter((state) => {
      const key = `developerPortal.installed.subscription.${state}`;
      return t(key as never) === key;
    });
    expect(missing).toEqual([]);
  });

  it.each(LOCALES)('%s labels every manager stall cause', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale] });
    const missing = STALL_CAUSES.filter((cause) => {
      const key = `manager.stalls.cause.${cause}`;
      return t(key as never) === key;
    });
    expect(missing).toEqual([]);
  });

  /**
   * Every provider-key status resolves through `stateLabel`, whose miss-fallback is the
   * raw key with underscores swapped for spaces — so an unlabelled status does not throw
   * or render a visible `dotted.key`, it renders plausible-looking ENGLISH ("lookup
   * failed") in all five locales. That is why this needs a test and not just review:
   * the failure mode is invisible in en and indistinguishable from real copy elsewhere.
   */
  it.each(LOCALES)('%s labels every provider probe status', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale] });
    const missing = PROVIDER_PROBE_STATES.filter((state) => {
      const key = `providerKeys.diagnostic.state.${state}`;
      return t(key as never) === key;
    });
    expect(missing).toEqual([]);
  });

  it.each(LOCALES)('%s labels every deploy run state', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale] });
    const missing = DEPLOY_RUN_STATES.filter((state) => {
      const key = `ide.deployRuns.status.${state}`;
      return t(key as never) === key;
    });
    expect(missing).toEqual([]);
  });

  it.each(LOCALES)('%s labels every campaign blocker', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale] });
    const missing = CAMPAIGN_BLOCKERS.filter((blocker) => {
      const key = `growth.campaigns.blocker.${blocker}`;
      return t(key as never) === key;
    });
    expect(missing).toEqual([]);
  });

  /**
   * The portfolio health card finishes BOTH of its sentences at runtime —
   * t(`health.blocker.${key}`) and t(`health.action.${key}`) off the same signal key.
   * `check:i18n-keys` can only prove the two prefixes exist; the suffixes are proven
   * here, by enumerating the registry that supplies them. A gap renders the dotted
   * path where the blocker or the recommended next action belongs.
   */
  it.each(LOCALES)('%s labels every portfolio health signal, blocker and action', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale] });
    // Several of these messages interpolate — next-intl falls back to the key when an
    // argument is missing, which is the same shape as a missing key. Supply the whole
    // argument surface (extras are ignored) so only a genuine gap fails.
    const values = { count: 2, score: 50 } as never;
    const missing = HEALTH_SIGNALS.flatMap((signal) =>
      [`pmo.health.blocker.${signal}`, `pmo.health.action.${signal}`].filter(
        (key) => t(key as never, values) === key,
      ),
    );
    expect(missing).toEqual([]);
  });

  it.each(LOCALES)('%s labels every RAG band and risk level', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale] });
    const keys = [
      ...['green', 'amber', 'red'].map((band) => `pmo.health.rag.${band}`),
      ...['low', 'medium', 'high'].map((risk) => `pmo.health.risk.${risk}`),
    ];
    expect(keys.filter((key) => t(key as never) === key)).toEqual([]);
  });

  // Canvas object-kind labels are asserted by `scripts/check-canvas-kind-labels.mjs`,
  // not here. The case that stood in this spot read `CREATION_OBJECT_REGISTRY` — the
  // frontend's list — while the defect it exists to catch is a kind added to the
  // CONTRACT package. That the two lists agree is already asserted, once, by
  // `creationObjectRegistry.test.ts`; what was missing was an assertion sourced from
  // the contract itself and fast enough that a contract author runs it. The guard is
  // both, and runs in the deploy chain, so a contract-package change now fails the
  // release that would have shipped an unlabelled kind rather than reding a suite in
  // a package its author was not editing.

  it.each(LOCALES)('%s labels every resume template', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale] });
    const missing = RESUME_TEMPLATES.filter(({ labelKey }) => {
      const key = `creationCanvas.resumeEditor.${labelKey}`;
      return t(key as never) === key;
    });
    expect(missing).toEqual([]);
  });

  /**
   * The session bar renders from a registry, so its labels never appear as a
   * literal at a `t(…)` call site and `check-i18n-keys.mjs` cannot see them.
   * That is how `prove` shipped: the action was added to the registry, the
   * board rendered `creationCanvas.proveThisIdea` as its button, and both
   * guards stayed green.
   */
  it.each(LOCALES)('%s labels every canvas session action', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale], onError: () => {} });
    const missing = CANVAS_SESSION_ACTIONS
      .flatMap(({ labelKey, activeLabelKey, titleKey }) => [labelKey, activeLabelKey, titleKey])
      .filter((key): key is string => Boolean(key))
      .map((key) => `creationCanvas.${key}`)
      .filter((key) => !t.has(key as never));
    expect(missing).toEqual([]);
  });

  /**
   * The outcome vocabulary is assembled inside `lib/outcomeMetrics.ts`, which
   * falls back to the English on the wire when a key is absent — so a missing
   * entry renders plausible English in every locale rather than a raw key, and
   * no other guard notices. The metric keys themselves are the SERVER's, and a
   * metric this build has not learned is expected; the fixed vocabulary and the
   * families this build does know are not.
   */
  it.each(LOCALES)('%s carries the outcome-metric vocabulary', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale], onError: () => {} });
    const missing = [
      ...OUTCOME_METRIC_MESSAGE_KEYS,
      ...[...OUTCOME_METRIC_FAMILY_ORDER, 'unfiled'].map((family) => `family.${family}`),
    ]
      .map((key) => `outcomeMetrics.${key}`)
      // `has`, not a render: half this vocabulary takes an ICU argument, and
      // formatting it argument-less would report a present key as missing. That
      // the messages FORMAT is already proven, for every leaf, at the bottom of
      // this file.
      .filter((key) => !t.has(key as never));
    expect(missing).toEqual([]);
  });

  it.each(LOCALES)('%s labels every creation canvas template', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale] });
    const missing = CREATION_TEMPLATES.flatMap(({ id }) => ['name', 'description'].map((field) => `creationCanvas.template.${id}.${field}`))
      .filter((key) => t(key as never) === key);
    expect(missing).toEqual([]);
  });

  it.each(LOCALES)('%s labels every creation canvas tour control', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale] });
    const missing = CREATION_CANVAS_TOUR_CONTROL_KEYS.filter((control) => {
      const key = `creationCanvas.${control}`;
      return t(key as never) === key;
    });
    expect(missing).toEqual([]);
  });

  it.each(LOCALES)('%s keeps the Twilio AI journey starter addressable and complete', (locale) => {
    const promptUseCases = CATALOGS[locale].promptUseCases as { items?: Array<Record<string, unknown>> } | undefined;
    const starter = promptUseCases?.items?.find((item) => item.id === 'twilio-ai-journey');
    expect(starter).toMatchObject({ category: 'apps' });
    expect(String(starter?.label || '')).toContain('Twilio');
    expect(String(starter?.prompt || '')).toContain('twilio');
    expect(String(starter?.prompt || '').length).toBeGreaterThan(200);
  });

  it.each(LOCALES)('%s resolves every registry-backed localization key', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale] as Pick<typeof en, 'creationCanvas' | 'form'>, onError: () => {} });
    const navGroups = [...NAV_GROUPS, ...FOR_HIRE_NAV_GROUPS, ...FREELANCER_NAV_GROUPS, ...SALES_NAV_GROUPS];
    const bottomNav = [
      ...bottomNavFor(false, false),
      ...bottomNavFor(true, false),
      ...bottomNavFor(true, true),
      ...bottomNavFor(true, false, true),
      ...bottomNavFor(true, false, false, true),
    ];
    // A kind chip's label may come from either the family bar's copy or the
    // canvas listing vocabulary, so the key is taken from `kindLabelKey` — the
    // same derivation the storefront renders with — rather than assumed to sit
    // under `marketplace.family.kind.*`.
    const familyKeys = FAMILY_IDS.flatMap((id) => {
      const family = FAMILIES[id];
      return [
        ...[family.labelKey, family.publishKey, family.noteKey].map((key) => `marketplace.family.${key}`),
        ...family.kinds.map(kindLabelKey),
      ];
    });
    const panelKeys = [
      ...Object.values(AI_INSIGHT_PANELS).flatMap((panel) => [`insights.aihub.${panel.titleKey}`, `insights.aihub.${panel.descKey}`]),
      ...Object.values(DELIVERY_PANELS).flatMap((panel) => [`insights.delivhub.${panel.titleKey}`, `insights.delivhub.${panel.descKey}`]),
      ...Object.values(DEVEX_PANELS).flatMap((panel) => [`insights.devexhub.${panel.titleKey}`, `insights.devexhub.${panel.descKey}`]),
      ...FINANCE_PANELS.flatMap((panel) => [`insights.${panel.titleKey}`, `insights.${panel.subtitleKey}`]),
    ];
    const keys = new Set([
      labelKeyPath(SCAN_ROW.labelKey)!,
      // Every public destination's title, and a tagline for the ones a mega-menu
      // column renders. This is the assertion that would have caught the Learn
      // menu shipping without one.
      ...PUBLIC_DESTINATIONS.map((entry) => destTitleKey(entry)),
      ...PUBLIC_DESTINATIONS.filter((entry) => MENU_COLUMNS.includes(entry.placement as never)).map(destTaglineKey),
      ...LEARN_COLUMNS.map((column) => `marketingNav.column.${column}`),
      // The Product menu IS the rail, so every rail row it shows needs a name
      // (the rail's own) and a one-liner (its explainer's, or its own).
      ...PRODUCT_STAGES.flatMap((stage) => [
        `nav.stage.${stage}`,
        ...productFacesFor(stage).flatMap((face) => [`nav.${face.titleKey}`, face.taglineKey]),
      ]),
      // The panel's index-rail labels. They are no longer reachable from the
      // registry — a reference page hands `ReferencePage` the same array it
      // renders its anchors from — so the keys are listed here directly. Only
      // the fixed-section pages key their labels in the catalog at all;
      // `/integrations` and the domain explainers label their rail from the copy
      // they are already rendering.
      ...['label', 'report', 'criteria', 'how', 'audits', 'faq', 'start']
        .map((section) => `referencePanel.section.${section}`),
      'marketingNav.megaFoot',
      'marketingNav.megaFootLearn',
      // The logged-out route teaser. Every nav row is a marketing page for a
      // signed-out visitor (`<RouteMarketing>`), and its hero pitch comes from
      // here — so a destination without one renders the generic gate under a
      // real destination's name, in four languages, silently. The generic tier's
      // own copy is asserted alongside it.
      ...teaserDestinationIds().map((id) => `routeMarketing.${destinationPitchKey(id)}`),
      'routeMarketing.generic.title',
      'routeMarketing.generic.description',
      // Tier 1 — the hand-authored surfaces' hero, highlights, FAQ and SEO copy.
      // The registry names these keys at runtime, so no `t('…')` literal exists
      // for `check-i18n-keys` to see; this is the only place a missing one shows.
      ...routeMarketingCatalogKeys(),
      // The worked LLM course, minted into the board in the board's language. A
      // gap here is persisted into somebody's course as a dotted key.
      ...llmCourseCatalogKeys().map((key) => `creationCanvas.${key}`),
      'methodology.youAreHere',
      // `referencePanel.crumb` is deliberately absent: it takes a `{seat}`
      // argument, and this list formats with none. The every-message-formats
      // test below covers it, deriving arguments from the message itself.
      ...navGroups.flatMap((group) => [
        `nav.${group.labelKey}`,
        ...(group.tabs ?? []).map((tab) => `nav.${tab.labelKey}`),
      ]),
      ...bottomNav.map(({ labelKey }) => `nav.${labelKey}`),
      // A stage's NAME is the rail's (`nav.stage.*`); its QUESTION belongs to
      // the methodology registry, which /features' arc table and
      // <MethodologySection> both read — it used to live under `featuresPage`,
      // where a shared component had no business reaching for it.
      ...STAGES.flatMap((stage) => [`nav.stage.${stage}`, `methodology.arcQuestion.${stage}`]),
      // Read → Prove → Build, and the proof forms, as rendered on
      // /features, /about, /pricing and /sell-builderforce.
      // `prompt` included: every card is a link into a canvas seeded with it, so
      // a locale missing one opens a blank board for that language only.
      ...METHOD_STEPS.flatMap((step) => (['title', 'question', 'body', 'prompt'] as const).map((f) => `methodology.${methodStepKey(step, f)}`)),
      ...PROOF_FORMS.flatMap(({ key }) => (['name', 'question', 'summary', 'prompt'] as const).map((f) => `methodology.${proofFormKey(key, f)}`)),
      'creationCanvas.founder.field.decisionRule',
      ...['pursue', 'pivot', 'kill'].map((key) => `creationCanvas.ideaDecision.${key}`),
      'growth.campaigns.transport.twilio', 'growth.composer.transportHint.twilio',
      'form.suppression', 'form.scheduleInvalid', 'form.emailChannel',
      'methodology.cardAction',
      ...['domains', 'seats', 'destinations', 'features'].map((stat) => `featuresPage.stat.${stat}`),
      ...FOOTER_COLUMNS.map((column) => `footer.${column.titleKey}`),
      ...familyKeys,
      // Every blog topic chip's label. The registry is a data table, so a new
      // topic is a row — and a row without a label renders its own dotted key
      // in the filter bar, in five languages.
      ...BLOG_TOPICS.map((topic) => `blog.topic.${topic.labelKey}`),
      // A widget's title, its group heading, and — now that WidgetCard renders it
      // — its optional one-line description. `descKey` had no assertion while it
      // had no consumer, so a widget could declare one the catalogs didn't have.
      ...listComponents().flatMap(({ titleKey, group, descKey }) => [
        `components.title.${titleKey}`,
        `components.group.${group}`,
        ...(descKey ? [`components.desc.${descKey}`] : []),
      ]),
      ...panelKeys,
      // Every comparison arena's tab label and blurb, and a vendor name for
      // every column in it. `/compare` renders the tab strip straight off
      // COMPARE_ARENAS, so an arena added to the registry without catalog copy
      // would put a dotted key on a tab in five languages.
      ...COMPARE_ARENAS.flatMap((arena) => [
        `compare.arenas.${arena.key}.label`,
        `compare.arenas.${arena.key}.blurb`,
        ...arena.competitors.map((column) => `compare.competitorLabels.${column.key}`),
        // ...and the leaf narrative each column's `/compare/{slug}` page renders.
        ...arena.competitors.flatMap((column) => [
          `compare.competitors.${column.key}.tagline`,
          `compare.competitors.${column.key}.summary`,
          `compare.competitors.${column.key}.verdict`,
        ]),
      ]),
    ]);
    expect(t('creationCanvas.noticeIdeaDecision', { verdict: 'PIVOT' })).toContain('PIVOT');
    expect(t('form.scheduled', { time: '12:34' })).toContain('12:34');
    const missing = [...keys].filter((key) => t(key as never) === key).sort();
    expect(missing).toEqual([]);
  });

  it('every COMPARE_ARENAS column has exactly one leaf page', () => {
    expect(compareLeafGaps()).toEqual([]);
  });

  /**
   * The matrix is a grid, and a grid drifts one cell at a time: a column added
   * to `COMPARE_ARENAS` with no `values` entry renders a silently empty cell
   * under a vendor's name, which reads as "not supported" rather than as the
   * missing data it is.
   */
  it.each(LOCALES)('%s fills every comparison cell for every arena column', (locale) => {
    const arenas = (CATALOGS[locale].compare as Record<string, unknown>).arenas as Record<
      string,
      {
        categories?: { id: string; rows?: { feature: string; values?: Record<string, string> }[] }[];
        faq?: { question?: string; answer?: string }[];
      }
    >;
    const gaps: string[] = [];
    for (const arena of COMPARE_ARENAS) {
      const categories = arenas?.[arena.key]?.categories ?? [];
      expect(categories.length, `${arena.key} has no categories`).toBeGreaterThan(0);
      // Each tab carries its own FAQ, so a tab without one renders a heading
      // over nothing — `MarketingFaq` self-gates and the section reads empty.
      const faq = arenas?.[arena.key]?.faq ?? [];
      expect(faq.length, `${arena.key} has no faq`).toBeGreaterThan(0);
      for (const item of faq) {
        if (!item.question?.trim() || !item.answer?.trim()) gaps.push(`${arena.key}/faq/${item.question ?? '(no question)'}`);
      }
      const columns = ['builderforce', ...arena.competitors.map((column) => column.key)];
      for (const category of categories) {
        for (const row of category.rows ?? []) {
          for (const column of columns) {
            if (!row.values?.[column]?.trim()) gaps.push(`${arena.key}/${category.id}/${row.feature}/${column}`);
          }
        }
      }
    }
    expect(gaps).toEqual([]);
  });

  /**
   * The marketing content registries (`lib/content/*`) hold STRUCTURE — ids,
   * hrefs, icons, order — and the catalogs hold the words, joined by key or by
   * index. Both joins fail silently: a missing key renders its dotted path, a
   * short array renders a card with no title, and the key-parity test above
   * cannot see either, because it compares catalogs only with each other.
   */
  it.each(LOCALES)('%s carries every marketing.content registry entry', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale], onError: () => {} });
    const keys = [
      contentKey('brand.tagline'),
      ...QUOTABLE_IDS.map((id) => contentKey(`quotable.${id}`)),
      ...DEFINED_TERM_IDS.flatMap((id) => ['name', 'description'].map((field) => contentKey(`definedTerms.${id}.${field}`))),
      ...PREREQUISITE_IDS.map(prerequisiteKey),
      ...Object.keys(PRODUCT_CAPABILITY_OPERATIONS).flatMap((id) => [operationsKey(id, 'owner'), operationsKey(id, 'limitation')]),
      ...SEO_INTEGRATIONS.flatMap(({ slug }) => (['category', 'tagline', 'summary'] as const).map((field) => integrationKey(slug, field))),
      ...(Object.keys(AUTH_PANELS) as AuthPanelId[]).flatMap((id) => [
        ...['eyebrow', 'heading', 'intro', 'quote'].map((field) => authPanelKey(id, field)),
        ...AUTH_PANELS[id].stats.flatMap((stat) => [authPanelKey(id, `stats.${stat}.value`), authPanelKey(id, `stats.${stat}.label`)]),
        ...AUTH_PANELS[id].bullets.flatMap(({ id: bullet }) => [authPanelKey(id, `bullets.${bullet}.title`), authPanelKey(id, `bullets.${bullet}.desc`)]),
      ]),
    ];
    expect(keys.filter((key) => !t.has(key as never))).toEqual([]);

    // Index-aligned joins: each catalog list is exactly as long as the registry
    // that pairs with it, and every list a registry entry reads is non-empty.
    const at = (path: string): unknown => path.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], CATALOGS[locale]);
    const len = (path: string) => (Array.isArray(at(path)) ? (at(path) as unknown[]).length : -1);
    const aligned: [string, number][] = [
      ['agents.capabilities', AGENT_CAPABILITIES.length],
      ['product.sections', PRODUCT_SECTIONS.length],
      ...PRODUCT_SECTIONS.map((section, i): [string, number] => [`product.sections.${i}.surfaces`, section.surfaces.length]),
      ['product.integrationMatrix.items', INTEGRATION_CAPABILITY_PROOF.length],
      ['product.workflowLimitations', WORKFLOW_PROOF_DEMOS.length],
      ['evermind.architecture.pillars', EVERMIND.pillarIcons.length],
      ['compare.pillars', COMPARE_PILLAR_ICONS.length],
      [contentKey('statValues'), len('product.statLabels')],
      ...FAQ_SETS.map((set): [string, number] => [faqKey(set), FAQ_SET_SIZES[set]]),
    ];
    expect(aligned.filter(([path, expected]) => len(path) !== expected).map(([path, expected]) => `${path}: ${len(path)} != ${expected}`)).toEqual([]);
    const lists = [
      ...SEO_INTEGRATIONS.map(({ slug }) => integrationKey(slug, 'useCases')),
      ...Object.keys(PRODUCT_CAPABILITY_OPERATIONS).map((id) => operationsKey(id, 'exports')),
    ];
    expect(lists.filter((path) => !(len(path) > 0))).toEqual([]);
  });

  it.each(LOCALES.filter((l) => l !== DEFAULT_LOCALE))('%s has exactly the keys en has', (locale) => {
    const paths = new Set(leaves(CATALOGS[locale]).map((l) => l.path));
    const missing = enPaths.filter((p) => !paths.has(p));
    const extra = [...paths].filter((p) => !enPaths.includes(p));
    expect({ missing, extra }).toEqual({ missing: [], extra: [] });
  });

  it.each(LOCALES)('%s: every message formats instead of falling back to its key', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale], onError: () => {} });
    const broken: string[] = [];
    for (const { path, message } of leaves(CATALOGS[locale])) {
      let out: string;
      try {
        out = hasTags(message)
          ? String(t.rich(path as never, { ...argsFor(message), ...tagsFor(message) } as never))
          : String(t(path as never, argsFor(message) as never));
      } catch {
        broken.push(path);
        continue;
      }
      // next-intl returns the key path verbatim when a message is missing or its
      // ICU fails to parse — the exact symptom this guards against.
      if (out === path) broken.push(path);
    }
    expect(broken).toEqual([]);
  });
});

describe('workspace view catalogs', () => {
  it.each(LOCALES)('%s resolves every workspace tab label', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale], onError: () => {} });
    const keys = WORKSPACE_VIEWS.map(({ id }) => 'creationCanvas.workspaceViews.tabs.' + id);
    expect(keys.filter((key) => t(key as never) === key)).toEqual([]);
  });
});

describe('room agent station catalogs', () => {
  // The agent station resolves these from registries — the run states, the run controls,
  // the declaration fields and the trace's step categories — so each must resolve in every
  // locale, not only match another catalog.
  const keys = [
    ...AGENT_RUN_STATES.map((state) => `roomAgents.state.${state}`),
    ...Object.keys(AGENT_RUN_CONTROL_TOOLS).flatMap((control) => [`roomAgents.control.${control}`, `roomAgents.done.${control}`]),
    ...MANIFEST_AGENT_DECLARATION_FIELDS.map((field) => `roomAgents.field.${field}`),
    ...TRACE_CATEGORIES.map((category) => `roomAgents.category.${category}`),
  ];

  it.each(LOCALES)('%s resolves every registry-backed roomAgents key', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale], onError: () => {} });
    expect(keys.filter((key) => t(key as never) === key)).toEqual([]);
  });
});

describe('environments registry keys', () => {
  // The Environments console computes these keys at runtime — the service states and groups, the action labels
  // (Detach / Reattach for a detaching session), the tabs, the log sources, the tiers and the hosts — so each must
  // resolve in every locale, not only match another catalog. Keyed by a Record where the source has only a type, so
  // a new action or host fails to compile here until it has copy.
  const actions = Object.keys({ restart: true, stop: true, start: true, rerun: true } satisfies Record<ServiceAction, true>) as ServiceAction[];
  const hosts = Object.keys({ browser: true, container: true, launcher: true } satisfies Record<RunSessionTargetId, true>);
  const keys = [
    ...Object.keys(SERVICE_TONE).map((state) => `environments.state.${state}`),
    ...SERVICE_GROUPS.map((group) => `environments.group.${group}`),
    ...actions.flatMap((action) => (['stop', 'detach', undefined] as const).map((stopKind) => `environments.action.${actionLabelKey(action, stopKind)}`)),
    ...ENVIRONMENT_TAB_IDS.map((id) => `environments.tabs.${id}`),
    ...ENVIRONMENT_LIST_TAB_IDS.map((id) => `environments.listTabs.${id}`),
    ...LOG_SOURCES.map((source) => `environments.logs.source_${source}`),
    ...ENVIRONMENT_TIERS.map((tier) => `environments.tier.${tier}`),
    ...hosts.map((host) => `environments.host.${host}`),
  ];

  it.each(LOCALES)('%s resolves every registry-backed environments key', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale], onError: () => {} });
    expect(keys.filter((key) => t(key as never) === key)).toEqual([]);
  });
});

describe('app agent declaration catalogs', () => {
  // The composer's clarifier and the declaration form resolve these from registries — the
  // clarifier's choices, the role kinds, the trigger kinds, the budget keys and the declaration
  // fields the form's preview lists — so each must resolve in every locale, not only match
  // another catalog. Keyed by a Record so a new role kind fails to compile here until it has copy.
  const roleKinds = Object.keys({ role: true, workload: true } satisfies Record<AgentDraftRoleKind, true>);
  const keys = [
    ...canvasComposerClarifiers().flatMap((clarifier) => [
      clarifier.labelKey,
      ...clarifier.choices.flatMap((choice) => [choice.labelKey, choice.titleKey]),
    ].map((key) => `creationCanvas.${key}`)),
    ...roleKinds.map((kind) => `agentForm.roleKindOption.${kind}`),
    ...AGENT_DRAFT_TRIGGER_KINDS.map((kind) => `agentForm.trigger.${kind}`),
    ...AGENT_BUDGET_KEYS.map((key) => `agentForm.budgetKey.${key}`),
    ...MANIFEST_AGENT_DECLARATION_FIELDS.map((field) => `agentForm.field.${field}`),
  ];

  it.each(LOCALES)('%s resolves every registry-backed clarifier and agentForm key', (locale) => {
    const t = createTranslator({ locale, messages: CATALOGS[locale], onError: () => {} });
    expect(keys.filter((key) => t(key as never) === key)).toEqual([]);
  });
});

describe('tool group summary catalogs', () => {
  it('resolves every summary label in every supported web and VS Code locale', () => {
    const catalogs = { en, de, es, fr, zh };
    for (const locale of LOCALES) {
      const suffix = locale === 'en' ? '' : `.${locale === 'zh' ? 'zh-cn' : locale}`;
      const vscode = JSON.parse(readFileSync(resolve(process.cwd(), `../clients/vscode/l10n/bundle.l10n${suffix}.json`), 'utf8'));
      for (const key of ['toolGroupCommands', 'toolGroupUsed', 'toolGroupFailed'] as const) {
        expect(catalogs[locale].brain.timeline[key]).toBeTruthy();
        expect(vscode[DEFAULT_TIMELINE_LABELS[key]]).toBeTruthy();
      }
    }
  });
});
