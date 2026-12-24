/**
 * Project reads the Studio's host slots need: the project's detected `AppBlueprint` (PRD 31 §W2),
 * `GET /api/projects/:id/blueprint` — the SAME route the web's `lib/appBlueprintApi` reads — so the
 * Python training import works on every host (web workspace, VS Code webview, Synapse) over its own
 * transport, not over the web's `apiClient`.
 *
 * A project with no detection yet answers `{ blueprint: null }`, and a 404 (no such project, or a
 * local-only canvas) is "there is none": both are `null`. Any other failure THROWS a coded
 * `StudioError` — "could not read it" is never "there is none".
 */
import type { AppBlueprint } from '@builderforce/creation-canvas-contract';
import { StudioError } from '../studioError';
import type { StudioTransport } from './transport';

export function createProjectsApi(transport: StudioTransport) {
  return {
    async fetchProjectBlueprint(projectId: number | string): Promise<AppBlueprint | null> {
      if (projectId === '' || projectId == null) return null;
      const res = await transport.stream(`/api/projects/${encodeURIComponent(String(projectId))}/blueprint`, { expectedErrors: [404] });
      if (res.status === 404) return null;
      if (!res.ok) throw new StudioError('projectBlueprintFailed', res.status);
      const body = (await res.json()) as { blueprint?: AppBlueprint | null } | null;
      return body?.blueprint ?? null;
    },
  };
}
