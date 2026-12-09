/**
 * What a failed service hands to the Brain ("Fix with the Brain"): its last error and its recent output, redacted
 * the way the diagnostics report is. Pure; the sentence around it is the catalog's (`environments.brain.fixPrompt`).
 */
import { redactSecrets } from '@builderforce/secret-redaction';
import type { ServiceView } from '@seanhogg/builderforce-webcontainers-core/app/view';
import type { RunLogLine } from '@/lib/runTarget/runTarget';

/** Output lines handed over: enough to see the crash, few enough that the prompt stays a prompt. */
export const HANDOFF_LOG_LINES = 20;

/** The service's last lines of output (its own and the runtime's notes), oldest first, secrets redacted. */
export function recentServiceOutput(lines: readonly RunLogLine[], serviceId: string, limit: number = HANDOFF_LOG_LINES): string {
  return lines
    .filter((line) => line.serviceId === serviceId)
    .slice(-limit)
    .map((line) => redactSecrets(line.text))
    .join('\n');
}

/** A type alias, not an interface: it is passed as translation values, which need an implicit index signature. */
export type FixPromptValues = {
  service: string;
  phase: string;
  message: string;
  output: string;
};

/** The values the fix prompt names, or null when the service has nothing recorded to fix. */
export function fixPromptValues(service: Pick<ServiceView, 'id' | 'lastError'>, lines: readonly RunLogLine[], noOutput: string): FixPromptValues | null {
  const error = service.lastError;
  if (!error) return null;
  return {
    service: service.id,
    phase: error.phase,
    message: redactSecrets(error.message),
    output: recentServiceOutput(lines, service.id) || noOutput,
  };
}
