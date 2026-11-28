import { strict as assert } from 'node:assert';
import { writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import * as vscode from 'vscode';
import type { OfflineWorkIdentity, OfflineWorkState } from '../../../packages/local-first/src/networkDenialScenario.js';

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
  const work = await vscode.commands.executeCommand<OfflineWorkState>('builderforce.localWork.readTicket', ticketId);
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
