/**
 * The failover policy the chat's NEXT turn runs under (PRD 51 D3), for the diagnostics report's
 * "Model failover:" line. The SAME resolver the host's run uses (`failoverPolicyFor`), over the same
 * inputs: the person's choice (a strict pin, the BYO pool or auto), the model surface and the saved
 * preference. A preference that cannot be read leaves the default (off, empty) — said on the console,
 * never swallowed, so the line stays honest about what the run would do.
 */
import {
  DEFAULT_FAILOVER_SETTINGS,
  failoverPolicyFor,
  parseFailoverSettings,
  routingModeForSelection,
  type FailoverPolicy,
} from '@seanhogg/builderforce-brain-embedded';
import { modelSelectionFrom } from '@seanhogg/builderforce-brain-ui';

type Surface = Parameters<typeof failoverPolicyFor>[0]['surface'];

export interface ChatChoice {
  model?: string | null;
  modelStrict?: boolean | null;
  routingMode?: string | null;
}

export async function chatFailoverPolicy(
  choice: ChatChoice,
  surface: Surface,
  readSettings: () => Promise<unknown>,
): Promise<FailoverPolicy> {
  const settings = await readSettings().then(parseFailoverSettings, (error: unknown) => {
    console.warn(`BuilderForce failover preference unreadable for diagnostics: ${error instanceof Error ? error.message : String(error)}`);
    return DEFAULT_FAILOVER_SETTINGS;
  });
  const selection = modelSelectionFrom({ model: choice.model ?? undefined, strict: !!choice.modelStrict, routingMode: choice.routingMode ?? undefined });
  return failoverPolicyFor({
    model: selection.mode === 'model' ? selection.model : null,
    routingMode: routingModeForSelection(selection) ?? null,
    surface,
    settings,
  });
}
