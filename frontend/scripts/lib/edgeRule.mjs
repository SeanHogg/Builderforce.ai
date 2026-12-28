import { findEdgeRuntimeViolations, ROUTE_MODULE } from './edgeRuntimeViolations.mjs';
import { findSecretRouteViolations } from './secretRouteDynamic.mjs';

const prefix = 'frontend/src/app/';
export const edgeRule = {
  id: 'check:edge-runtime', scope: 'repo', targets: ['frontend/src'],
  accepts: file => file.startsWith(prefix) && ROUTE_MODULE.test(file.slice(file.lastIndexOf('/') + 1)),
  run(texts) {
    const modules = [];
    for (const [file, source] of texts) {
      if (this.accepts(file)) modules.push({ file: file.slice(prefix.length), source });
    }
    return [...findEdgeRuntimeViolations(modules), ...findSecretRouteViolations(modules)]
      .map(({ file, problem }) => ({ file: prefix + file, line: 1, message: problem }));
  },
};
