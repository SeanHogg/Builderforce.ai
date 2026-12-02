import type { BrainAction } from '@/lib/brain';
import type { WorkspaceRun } from './useWorkspaceRun';

export function workspaceApplicationActions(application: WorkspaceRun['application']): BrainAction[] {
  const empty = { type: 'object' as const, properties: {} };
  return [
    {
      name: 'workspace_application_write_manifest',
      description: 'Validate and persist the full v1 builderforce.json for this workspace, including services, routes, resource bindings, jobs, policies and environments. Use the workspace file tools for the service source code. Changes take effect on the next application start.',
      parameters: { type: 'object', properties: { manifest: { type: 'string', description: 'The complete v1 manifest as JSON text.' } }, required: ['manifest'] },
      mutates: true, run: ({ manifest }: { manifest?: unknown }) => application.writeManifest(typeof manifest === 'string' ? manifest : ''),
    },
    {
      name: 'workspace_application_start',
      description: 'Start the current project from .builderforce/builderforce.json. Use the workspace file tools to author the v1 manifest and service sources first. Declare databases, storage, queues, jobs and bindings in the manifest. Stop and start the application to apply manifest changes. A declined capability is returned with its code and detail.',
      parameters: empty, mutates: true, run: () => application.start(),
    },
    {
      name: 'workspace_application_status',
      description: 'Read the running manifest application’s services, state, preview URLs and available resource diagnostics.',
      parameters: empty, mutates: false, run: () => Promise.resolve(application.status()),
    },
    {
      name: 'workspace_application_restart_service',
      description: 'Restart one service from the current application by its manifest service ID.',
      parameters: { type: 'object', properties: { serviceId: { type: 'string', description: 'The declared service ID.' } }, required: ['serviceId'] },
      mutates: true, run: ({ serviceId }: { serviceId?: unknown }) => application.restart(typeof serviceId === 'string' ? serviceId : ''),
    },
    {
      name: 'workspace_application_stop',
      description: 'Stop the manifest application and release its preview session.',
      parameters: empty, mutates: true, run: () => application.stop(),
    },
  ];
}
