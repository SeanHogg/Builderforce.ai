/** Operator-selected, canonical positive execution IDs. A malformed list selects no executions. */
export function executionRolloutIds(setting: string | undefined): number[] {
  if (!setting?.trim()) return [];
  const ids = setting.split(',').map(part => part.trim());
  if (ids.some(id => !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)))) return [];
  return [...new Set(ids.map(Number))];
}

export function executionSelected(setting: string | undefined, executionId: number | undefined): boolean {
  return executionId !== undefined && executionRolloutIds(setting).includes(executionId);
}
