import { saveSession } from '../global-setup';
import { login, projectId, verifyProjectAccess } from './bf';

const session = await login();
const project = projectId();
if (project !== null) {
  await verifyProjectAccess(session, project);
  console.log(`[qa-e2e] verified access to project #${project}`);
}
saveSession(session);
