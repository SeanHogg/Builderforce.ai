/** The run-efficiency tier: the pipeline's own execution (spans, counters, CPU profile) checked for wasted work. Pure. */
export * from './contract.js';
export { analyzeRunEfficiency, EFFICIENCY_RULE_IDS, EFFICIENCY_RULES } from './registry.js';
export { normalizeProfileUrl, summarizeCpuProfile, type CpuProfile, type CpuProfileNode, type CpuProfileOptions } from './cpuProfile.js';
export { operationCounts } from './rules/cardinalityExceeded.js';
export { orchestrationMs, orchestrationP50Ms } from './rules/orchestrationShare.js';
export * from './workflowRegistry.js';
export { efficiencyBudgetsOf } from './budgets.js';
