import { named } from './named.js';
import { obj, S } from '../builtinToolSchema.js';

export const sessionTools = named({
  'session.current_model': {
    description:
      'Report which LLM model is serving this conversation — id, vendor, tier, label, the plan/product billing it, and whether it is a PREMIUM (any-paid-OpenRouter) selection carrying the flat per-request surcharge. '
      + 'Call this to answer "what model are you running on?" / "what model was used?". '
      + 'The caller normally supplies `model` (the id it observed on the turn, from the x-builderforce-model response header) — then the answer is exact. '
      + 'With no `model` the gateway auto-selects per turn, so this reports the plan default instead and says so via `source`.',
    parameters: obj({ model: S }),
    mutates: false,
  },
});
