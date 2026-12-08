/**
 * What every RuntimeService use case runs against: the three repositories and the optional ports
 * (see {@link RuntimePorts}). `RuntimeService` holds one of these and hands it to each use case, so
 * a use case is a plain function over `deps` rather than a method on a growing class.
 */
import type { IExecutionRepository } from '../../domain/execution/IExecutionRepository';
import type { ITaskRepository } from '../../domain/task/ITaskRepository';
import type { IAuditRepository } from '../../domain/audit/IAuditRepository';
import type { RuntimePorts } from './ports';

export interface RuntimeDeps {
  readonly executions: IExecutionRepository;
  readonly tasks: ITaskRepository;
  readonly audit: IAuditRepository;
  /** Every optional side-effect / resolver seam — see {@link RuntimePorts}. */
  readonly ports: RuntimePorts;
}
