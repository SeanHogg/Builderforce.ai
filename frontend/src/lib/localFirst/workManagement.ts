/** The web work API over the shared project and ticket repository. */
import {
  createLocalWorkRepository,
  LocalWorkRepositoryError,
  type EntityDestination,
  type LocalWorkRepositoryOptions,
} from '@builderforce/local-first';

export type { LocalProject, LocalWorkTicket as LocalTicket } from '@builderforce/local-first';
export type LocalWorkManagementOptions = Omit<LocalWorkRepositoryOptions, 'allowServerReferences'>;

export class LocalWorkError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'LocalWorkError';
  }
}

async function webWork<T>(mutation: () => Promise<T>): Promise<T> {
  try {
    return await mutation();
  } catch (error) {
    if (!(error instanceof LocalWorkRepositoryError)) throw error;
    const code = error.code === 'project_name_required' || error.code === 'ticket_title_required'
      ? 'invalid_title'
      : error.code.startsWith('destination_') ? 'cross_destination' : error.code;
    throw new LocalWorkError(code, error.message);
  }
}

export function createLocalWorkManagement(options: LocalWorkManagementOptions) {
  const repo = createLocalWorkRepository({ ...options, allowServerReferences: false });
  return {
    listProjects: repo.listProjects,
    listTickets: repo.listTickets,
    createProject: (...args: Parameters<typeof repo.createProject>) => webWork(() => repo.createProject(...args)),
    updateProject: (...args: Parameters<typeof repo.updateProject>) => webWork(() => repo.updateProject(...args)),
    deleteProject: (...args: Parameters<typeof repo.deleteProject>) => webWork(() => repo.deleteProject(...args)),
    createTicket: (...args: Parameters<typeof repo.createTicket>) => webWork(() => repo.createTicket(...args)),
    updateTicket: (...args: Parameters<typeof repo.updateTicket>) => webWork(() => repo.updateTicket(...args)),
    changeTicketStatus: (...args: Parameters<typeof repo.changeTicketStatus>) => webWork(() => repo.changeTicketStatus(...args)),
    setTicketArchived: (...args: Parameters<typeof repo.setTicketArchived>) => webWork(() => repo.setTicketArchived(...args)),
    deleteTicket: (...args: Parameters<typeof repo.deleteTicket>) => webWork(() => repo.deleteTicket(...args)),
    bindLocalWorkDestination: (ids: readonly string[], to: EntityDestination) => webWork(() => repo.bindDestination({ ids, to })),
  };
}

export type LocalWorkManagement = ReturnType<typeof createLocalWorkManagement>;
