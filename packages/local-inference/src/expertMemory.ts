/**
 * How much memory a person gives the experts of a mixture-of-experts model (bfi's `expertMemory`, its
 * `BFI_EXPERT_MEMORY`), and where that puts them. The rule is bfi's own (`bfi-runtime` `expert_memory/choice.rs`,
 * `placed`), so the picker and the load agree.
 *
 * bfi checks the setting and words its refusal. Read here is only the number a stated size stands for, which the
 * fit adds up; a setting this cannot read counts as `auto`, and the load then says what is wrong with it.
 */
import { pagedBytes, type ExpertSizes } from './expertPaging.js';

/** `auto`, `all`, or a size in bytes. */
type ExpertMemory = 'auto' | 'all' | number;

const spelled = (setting: string | number | undefined): string => String(setting ?? '').trim().toLowerCase();

/** Whether nobody chose: the engine is then told nothing and goes by its own rule, `BFI_EXPERT_MEMORY` included. */
export const isDefaultExpertMemory = (setting: string | number | undefined): boolean => ['', 'auto'].includes(spelled(setting));

/** A size as bfi spells it: a number of bytes, or one with a decimal (`gb`) or binary (`gib`) unit. */
const SIZE = /^([\d.]+)\s*(?:([kmgt])(i?))?b?$/;

function expertMemoryOf(setting: string | number | undefined): ExpertMemory {
  const said = spelled(setting);
  if (said === 'all') return 'all';
  const [, amount, prefix, binary] = SIZE.exec(said) ?? [];
  // bfi reads no unit without its `b` (`24g`).
  if (amount === undefined || (prefix && !said.endsWith('b'))) return 'auto';
  const bytes = Number(amount) * (prefix ? (binary ? 1024 : 1000) ** ('kmgt'.indexOf(prefix) + 1) : 1);
  return bytes >= 1 ? Math.floor(bytes) : 'auto';
}

export interface ExpertPlan {
  /** The person's setting, as they wrote it. */
  setting: string | number | undefined;
  /** What the model takes with every expert in memory, its KV cache and working set included. */
  whole: number;
  /** The most the engine may take. */
  ceiling: number;
  /** All of the model may be held. */
  fitsWhole: boolean;
  /** What the engine read from the model's file; undefined before the download. */
  experts: ExpertSizes | undefined;
}

/**
 * Where the experts go: all in `memory`, read from `disk`, `refused` for want of memory, or `unknown` when only the
 * model's file can say whether what there is will do.
 */
export function placeExperts({ setting, whole, ceiling, fitsWhole, experts }: ExpertPlan): 'memory' | 'disk' | 'unknown' | 'refused' {
  const asked = expertMemoryOf(setting);
  // Never read from disk.
  if (asked === 'all') return fitsWhole ? 'memory' : 'refused';
  if (asked === 'auto' && fitsWhole) return 'memory';
  // A stated size is read from disk even where all of the model would fit.
  if (!experts) return fitsWhole ? 'disk' : 'unknown';
  const budget = asked === 'auto' ? experts.minBudgetBytes : asked;
  return budget >= experts.minBudgetBytes && pagedBytes(whole, experts, budget) <= ceiling ? 'disk' : 'refused';
}
