/** The UTC day (`YYYY-MM-DD`) and month (`YYYY-MM`) a millisecond timestamp falls in: the ONE bucket boundary every spend bucket resets on. */
export const dayOf = (at: number): string => new Date(at).toISOString().slice(0, 10);
export const monthOf = (at: number): string => dayOf(at).slice(0, 7);
