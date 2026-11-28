/** The domain-tool input adapter for the shared local work repository. */
import { createLocalWorkRepository } from './localWorkRepository.js';
import { LocalWorkRepositoryError } from './localWorkShared.js';
import type { EntityDestination, LocalRecord, ProjectValue, TicketTaskType, TicketValue } from './records.js';
import type { LocalFirstStore } from './store.js';

export interface CreateLocalProjectInput {
  name: string;
  key?: string;
  status?: string;
  id?: string;
  deviceId: string;
  destination?: EntityDestination;
  occurredAt?: string;
}

export interface CreateLocalTicketInput {
  projectId: string;
  title: string;
  description?: string;
  status?: string;
  priority?: string;
  parentTicketId?: string;
  taskType?: TicketTaskType;
  chatClientId?: string;
  id?: string;
  deviceId: string;
  occurredAt?: string;
}

export interface LocalWork {
  createProject(input: CreateLocalProjectInput): Promise<LocalRecord<ProjectValue>>;
  createTicket(input: CreateLocalTicketInput): Promise<LocalRecord<TicketValue>>;
}

function repository(store: LocalFirstStore, input: { id?: string; deviceId: string }) {
  const deviceId = input.deviceId.trim();
  if (!deviceId) throw new Error('device_id_required');
  if (input.id !== undefined && !input.id.trim()) throw new Error('client_entity_id_must_be_stable_uuid');
  return createLocalWorkRepository({ store, deviceId, allowServerReferences: false });
}

async function write<T>(mutation: () => Promise<T>): Promise<T> {
  try {
    return await mutation();
  } catch (error) {
    if (error instanceof LocalWorkRepositoryError) {
      throw Object.assign(new Error(error.code), { code: error.code });
    }
    throw error;
  }
}

export function createLocalWork(store: LocalFirstStore): LocalWork {
  return {
    createProject: (input) => write(() => repository(store, input).createProject(input)),
    createTicket: (input) => write(() => repository(store, input).createTicket({
      ...input,
      status: input.status?.trim() || 'backlog',
    })),
  };
}
