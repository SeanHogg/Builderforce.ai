import { createProject } from '@/lib/api';
import type { CanvasModelStudioStarter, ProjectTypeEntry } from '@builderforce/ide-templates/project-types';

/**
 * The project a Model Studio starter (`ai-existing`, `ai-scratch`, `ai-knowledge-pack`) opens:
 * the one the link names, else a new project of the type's modality, created in the workspace.
 */
export async function modelStudioStarterProject(
  type: Pick<ProjectTypeEntry, 'modality'>,
  title: string,
  projectId?: number,
): Promise<number> {
  if (projectId !== undefined) return projectId;
  const project = await createProject({ name: title, modality: type.modality });
  return project.id;
}

/** The starter's link with the project pinned, so a reload opens the same project instead of making another. */
export function modelStudioStarterHref(starter: Pick<CanvasModelStudioStarter, 'href'>, projectId: number): string {
  return `${starter.href}&projectId=${encodeURIComponent(String(projectId))}`;
}
