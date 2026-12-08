import type { DurableErrorReporter } from '../../application/observability/durableErrorReporter';

/** The `Name: message` text a handled failure carries in its log details. */
export const errorText = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);

/**
 * A `.catch` handler that REPORTS a handled failure with its text beside the run's identifiers.
 *
 * Every alarm-driven DO (`AnalysisRunnerDO`, `CloudRunnerDO`) closes its best-effort writes the
 * same way: report the error under an operation, with a `[tag] what failed` log line whose
 * details name the run and the error text. Spelled out at each site that was seven lines of
 * object literal; it is one call here, and the error text is formatted in exactly one place.
 */
export function reportFailureAs(
  report: DurableErrorReporter,
  operation: string,
  logMessage: string,
  details: Record<string, unknown>,
  level?: 'warning',
): (error: unknown) => void {
  return (error) => report(error, {
    operation,
    ...(level ? { level } : {}),
    context: { logMessage, details: { ...details, error: errorText(error) } },
  });
}
