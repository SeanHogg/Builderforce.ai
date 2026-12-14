import { defaultPreviewOf, preferredSiteOf } from '@seanhogg/builderforce-webcontainers/app';
import type { RunService } from './runTarget';

/** A run service as the package's preview rule reads it, keeping the run service it stands for. */
interface Candidate {
  id: string;
  type: string;
  role?: string;
  preview?: boolean;
  url?: string;
  run: RunService;
}

const candidateOf = (run: RunService): Candidate => ({
  id: run.id,
  type: 'application',
  ...(run.role ? { role: run.role } : {}),
  ...(run.preview ? { preview: true } : {}),
  ...(run.url ? { url: run.url } : {}),
  run,
});

/**
 * The service the Studio's preview frames by default: the package's ONE rule (`defaultPreviewOf` from
 * `@seanhogg/builderforce-webcontainers/app`) over the services that can ever serve a page (`previewable`: exposed, an application,
 * with a port). The intended site (the service marked `preview`, else the first frontend or site) once it has a URL; while it is
 * starting (previewable, no URL yet) nothing, so the caller keeps waiting: an API that serves first must not take its place. A
 * frontend that is not previewable at all (not on the ingress, no port) never blocks. With no site intended, the first with a URL.
 */
export function previewServiceOf(services: readonly RunService[]): RunService | undefined {
  return defaultPreviewOf(services.filter((service) => service.previewable).map(candidateOf), (candidate) => candidate.run.state === 'live' && !!candidate.run.url)?.run;
}

/**
 * The tab the preview opens on, and the service a tool defaults to: `previewServiceOf`, else (nothing serves yet) the intended
 * site's own tab so it shows its starting state, else the first previewable service. The ONE answer for the Studio frame, the
 * preview panel and the runtime tools.
 */
export function defaultPreviewTabOf(services: readonly RunService[]): RunService | undefined {
  const tabs = services.filter((service) => service.previewable);
  return previewServiceOf(tabs) ?? preferredSiteOf(tabs) ?? tabs[0];
}

export type ApplicationPreviewPhase = 'idle' | 'starting' | 'live' | 'failed' | 'noWebPreview';

/** Report the exposed service the frame is waiting for, even if another service is already live. */
export function applicationPreviewOf(services: readonly RunService[]): { phase: ApplicationPreviewPhase; url?: string } {
  const service = defaultPreviewTabOf(services);
  if (!service) return { phase: services.some((run) => run.state === 'failed') ? 'failed' : 'noWebPreview' };
  if (service.state === 'failed') return { phase: 'failed' };
  if (service.state === 'stopped') return { phase: 'idle' };
  return service.state === 'live' && service.url ? { phase: 'live', url: service.url } : { phase: 'starting' };
}
