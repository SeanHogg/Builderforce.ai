/** The notebook compares the same held-out rows in three fresh processes. */
export interface OptimizationMeasurements {
  rougeL: number;
  loadMs: number;
  peakBytes: number;
  latencyMs: number;
  tokensPerSec: number;
}

export interface OptimizationComparison {
  baseline: OptimizationMeasurements;
  retrieval: OptimizationMeasurements;
  candidate: OptimizationMeasurements;
  evalRows: number;
}

export type OptimizationVerdict = 'qualityDrop' | 'tradeoff' | 'insufficient' | 'review';

export function beatsBothControls(candidate: number, baseline: number, retrieval: number): boolean {
  return candidate > baseline && candidate > retrieval;
}

/** A positive result permits human review. It never initiates publication. */
export function optimizationVerdict({ baseline, retrieval, candidate, evalRows }: OptimizationComparison): OptimizationVerdict {
  const controls = [baseline, retrieval];
  if (!beatsBothControls(candidate.rougeL, baseline.rougeL, retrieval.rougeL)) return 'qualityDrop';
  if (controls.some(control =>
    candidate.loadMs > control.loadMs || candidate.latencyMs > control.latencyMs ||
    candidate.peakBytes > control.peakBytes || candidate.tokensPerSec < control.tokensPerSec
  )) return 'tradeoff';
  return evalRows < 30 ? 'insufficient' : 'review';
}
