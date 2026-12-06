export type BootstrapDecision = 'run' | 'skip' | 'refuse';
export function bootstrapDecision(
  existingTables: number,
  flags?: { force?: boolean; ifEmpty?: boolean },
): BootstrapDecision;
