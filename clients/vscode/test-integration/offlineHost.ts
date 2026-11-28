import { strict as assert } from 'node:assert';
import { writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import * as vscode from 'vscode';
import type { OfflineWorkIdentity, OfflineWorkState } from '../../../packages/local-first/src/networkDenialScenario.js';
import { approveNativeConsent } from './offlineConsent.js';

async function readTicket(ticketId: string): Promise<OfflineWorkState | undefined> {
  const work = await vscode.commands.executeCommand<OfflineWorkState>('builderforce.localWork.readTicket', ticketId);
  // VS Code presents an outstanding journal row as "syncing", even when the policy keeps it queued.
  return work?.status === 'syncing' ? { ...work, status: 'pending' } : work;
}

async function grantSync(ticketId: string): Promise<OfflineWorkState> {
  const portFile = process.env.BF_VSIX_DEBUG_PORT_FILE;
  assert.ok(portFile, 'disposable profile debugger port file missing');
  assert.equal((await readTicket(ticketId))?.status, 'pending', 'work must still be pending before granting sync');
  const config = vscode.workspace.getConfiguration('builderforce');
  assert.equal(config.get('platform.synchronize'), false, 'test must sign in with sync disabled');

  const finished = new AbortController();
  const signIn = Promise.resolve(vscode.commands.executeCommand('builderforce.signIn'));
  let consentError: unknown;
  void approveNativeConsent(portFile, finished.signal).catch((error) => { consentError = error; });
  const deadline = delay(75_000, undefined, { signal: finished.signal }).then(() => {
    throw new Error('BuilderForce device sign-in did not complete', { cause: consentError });
  });
  try {
    await Promise.race([signIn, deadline]);
  } finally {
    finished.abort();
  }

  // Change the ordinary user setting only after sign-in, so the coordinator gets an
  // explicit grant after the real provider and tenant-token exchange have completed.
  assert.equal((await readTicket(ticketId))?.status, 'pending', 'sign-in alone must not replay while sync is disabled');
  await config.update('platform.synchronize', true, vscode.ConfigurationTarget.Global);
  const until = Date.now() + 45_000;
  let result: OfflineWorkState | undefined;
  do {
    result = await readTicket(ticketId);
    if (result?.status === 'synced') return result;
    await delay(250);
  } while (Date.now() < until);
  throw new Error(`ticket did not receive a sync receipt (last status: ${result?.status ?? 'missing'})`);
}

export async function runOfflineHostPhase(): Promise<void> {
  const extension = vscode.extensions.getExtension('builderforce.builderforce-ai');
  assert.ok(extension, 'packaged BuilderForce extension missing');
  await extension.activate();
  const session = await vscode.authentication.getSession('builderforce', [], { silent: true });
  assert.equal(session, undefined, 'expected a signed-out profile');
  const phase = process.env.BF_VSIX_OFFLINE_PHASE;
  const ticketId = phase === 'act'
    ? (await vscode.commands.executeCommand<OfflineWorkIdentity>('builderforce.localWork.createLinkedTicket', {
        projectName: 'Offline project', title: 'Offline linked ticket',
      }))?.ticketId
    : process.env.BF_VSIX_OFFLINE_TICKET;
  assert.ok(ticketId, 'local ticket missing');
  const work = phase === 'grant' ? await grantSync(ticketId) : await readTicket(ticketId);
  assert.ok(work, 'local ticket could not be read');
  if (process.env.BF_VSIX_OFFLINE_INJECT === '1') {
    // Intentional native transport bypass to prove the namespace recorder catches traffic even when
    // the application accounting hook is skipped. The launcher verifies the loopback mapping first.
    await new Promise<void>((resolve) => {
      const request = get('http://api.builderforce.ai/api/offline-acceptance-probe', (response) => {
        response.resume();
        response.once('end', resolve);
      });
      request.once('error', () => resolve());
      request.setTimeout(3_000, () => request.destroy());
    });
  }
  const account = await vscode.commands.executeCommand<{ attempted: number }>('builderforce.diagnostics.networkAccount');
  assert.equal(typeof account?.attempted, 'number', 'host request account missing');
  const result = process.env.BF_VSIX_OFFLINE_RESULT;
  assert.ok(result, 'missing phase result path');
  await writeFile(result, JSON.stringify({ work, attempted: account.attempted }));
}
