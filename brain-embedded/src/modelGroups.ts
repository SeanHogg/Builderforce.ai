/**
 * The model list as the person reads it: grouped by WHO IT BELONGS TO, and filtered by what their ACCOUNT STATE offers.
 * Pure over the rows `buildModelItems` already makes (no second list): the `/` menu's Agents tab renders the sections,
 * and the role pickers flatten the same sections, so the two can never offer different models.
 *
 *   Builderforce      - the routed pool ("Builderforce Free" / "PRO") and, for a viewer who may pin, its catalogue
 *   This device       - models served by a runtime on this machine
 *   Your own logins   - a hosted runtime reached with the person's own login from here (Kimi Code CLI): no account needed
 *   Connected accounts- the BYO pool and the provider accounts connected on Builderforce
 *   Workspace models  - saved workspace LLM configs
 */
import { buildModelItems, DEFAULT_MODEL_CHOICE_LABELS, type ChatModelOptions, type ModelChoiceLabels, type ModelItem } from './modelChoice';
import type { ModelIdentityContext, ViewerTier } from './modelIdentity';

export type ModelGroup = 'builderforce' | 'device' | 'logins' | 'accounts' | 'workspace';

/** The groups, in display order. */
export const MODEL_GROUPS: readonly ModelGroup[] = ['builderforce', 'device', 'logins', 'accounts', 'workspace'];

const isLocalRef = (item: ModelItem): boolean => item.selection.mode === 'model' && item.selection.model.startsWith('local/');

/** Which group a row belongs to. */
export function modelGroupOf(item: ModelItem): ModelGroup {
  switch (item.category) {
    case 'auto':
    case 'free':
    case 'plan':
    case 'paid':
      return 'builderforce';
    case 'local':
      return 'device';
    case 'byo':
      // A hosted runtime reached from this machine (`local/kimi-code/...`) is the person's own login, not a connected account.
      return isLocalRef(item) ? 'logins' : 'accounts';
    case 'configured':
      return 'workspace';
  }
}

/** The pool's catalogue rows (what a free viewer sees locked behind PRO). */
const isPoolModel = (item: ModelItem): boolean => item.category === 'free' || item.category === 'plan' || item.category === 'paid';

/**
 * The ids the viewer's own CONNECTED ACCOUNTS serve (`byo` rows that are not a `local/` login) - the data
 * `tierAllowsSelection` reads to let a free viewer pin them.
 */
export function byoModelIds(items: readonly ModelItem[]): Set<string> {
  const ids = new Set<string>();
  for (const item of items) {
    if (item.category === 'byo' && item.selection.mode === 'model' && !isLocalRef(item)) ids.add(item.selection.model);
  }
  return ids;
}

/**
 * The ids the viewer's connected accounts serve, derived from the model OPTIONS: the ONE derivation every host plans Agent Flow with
 * (the Agents tab, the editor's run ports and the web composer), so a Free viewer's pin on an own-account model holds the same way
 * everywhere. Labels only decorate rows, so a host with none passes none.
 */
export function byoIdsOfModelOptions(
  options: ChatModelOptions,
  labels: ModelChoiceLabels = DEFAULT_MODEL_CHOICE_LABELS,
  identity?: ModelIdentityContext,
  signedIn = true,
): Set<string> {
  return byoModelIds(buildModelItems(options, labels, identity, { signedIn }));
}

/**
 * The rows this account state may be offered.
 *   paid      - everything.
 *   free      - the pool row, never a pool model; everything else.
 *   signedOut - no Builderforce pool and no account: models on this device and the person's own logins only.
 */
export function tierModelItems(items: readonly ModelItem[], tier: ViewerTier): ModelItem[] {
  if (tier === 'paid') return [...items];
  if (tier === 'free') return items.filter((item) => !isPoolModel(item));
  return items.filter((item) => modelGroupOf(item) === 'device' || modelGroupOf(item) === 'logins');
}

export interface ModelGroupSection {
  group: ModelGroup;
  items: ModelItem[];
  /** The Builderforce group of a free viewer: the catalogue exists but pinning it needs PRO (render one locked row). */
  poolPinsLocked: boolean;
}

/** The viewer's sections in display order; empty groups are left out. */
export function groupModelItems(items: readonly ModelItem[], tier: ViewerTier): ModelGroupSection[] {
  const offered = tierModelItems(items, tier);
  const locked = tier === 'free' && items.some(isPoolModel);
  const sections: ModelGroupSection[] = [];
  for (const group of MODEL_GROUPS) {
    const rows = offered.filter((item) => modelGroupOf(item) === group);
    const poolPinsLocked = group === 'builderforce' && locked;
    if (rows.length > 0 || poolPinsLocked) sections.push({ group, items: rows, poolPinsLocked });
  }
  return sections;
}
