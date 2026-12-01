/** Decisions shared by the packaged Web, Rovr and VSIX acceptance drivers. */
export const NETWORK_DENIAL_HOSTS = ['web', 'rovr', 'vsix'] as const;
export type NetworkDenialHost = (typeof NETWORK_DENIAL_HOSTS)[number];

export interface OfflineWorkIdentity {
  ticketId: string;
  chatId: string;
}

export interface OfflineWorkState extends OfflineWorkIdentity {
  status: string;
}

export interface NetworkDenialDriver {
  host: NetworkDenialHost;
  boot(): Promise<void>;
  act(): Promise<OfflineWorkIdentity>;
  restart(): Promise<void>;
  read(identity: OfflineWorkIdentity): Promise<OfflineWorkState>;
  /** Count platform attempts in the current host, excluding requests the policy refused. */
  account(): Promise<{ attempted: number }>;
  /** Accumulated OS/transport observations independent of the application's account. */
  observed(): Promise<{
    platformConnections: number;
    syncPushes: number;
    /** The requests behind `platformConnections`, as "METHOD host/path" — named in the failure so CI shows who connected. */
    unexpected?: readonly string[];
  }>;
  /** Grant sync against the fake server and wait for the live surface to present its receipt. */
  grant(identity: OfflineWorkIdentity): Promise<void>;
}

export class NetworkDenialViolation extends Error {
  constructor(
    readonly host: NetworkDenialHost,
    readonly phase: 'act' | 'restart' | 'grant',
    readonly evidence: string,
  ) {
    super(`${host} (${phase}): ${evidence}`);
    this.name = 'NetworkDenialViolation';
  }
}

function check(host: NetworkDenialHost, pass: boolean, phase: NetworkDenialViolation['phase'], evidence: string): void {
  if (!pass) throw new NetworkDenialViolation(host, phase, evidence);
}

function assertWork(
  host: NetworkDenialHost, actual: OfflineWorkState, expected: OfflineWorkIdentity,
  status: string, phase: 'restart' | 'grant',
): void {
  check(host, actual.ticketId === expected.ticketId && actual.chatId === expected.chatId, phase, 'ticket or chat identity changed');
  check(host, actual.status === status, phase, `expected ${status} ticket, saw ${actual.status}`);
}

/** Run the denied phase in environments where an account grant is unavailable. */
export async function runDeniedWorkPhase(driver: Omit<NetworkDenialDriver, 'grant'>): Promise<OfflineWorkIdentity> {
  const assertDenied = async (phase: 'act' | 'restart'): Promise<void> => {
    const [{ attempted }, { platformConnections, syncPushes }] = await Promise.all([driver.account(), driver.observed()]);
    check(driver.host, attempted === 0, phase, `attempted ${attempted} platform requests`);
    check(driver.host, platformConnections === 0, phase, `observed ${platformConnections} platform connections`);
    check(driver.host, syncPushes === 0, phase, `observed ${syncPushes} sync pushes`);
  };

  await driver.boot();
  const identity = await driver.act();
  check(driver.host, !!identity.ticketId && !!identity.chatId, 'act', 'local ticket or chat was missing');
  await assertDenied('act');

  await driver.restart();
  assertWork(driver.host, await driver.read(identity), identity, 'pending', 'restart');
  await assertDenied('restart');
  return identity;
}

export async function runNetworkDenialScenario(driver: NetworkDenialDriver): Promise<OfflineWorkState> {
  const identity = await runDeniedWorkPhase(driver);
  await driver.grant(identity);
  const result = await driver.read(identity);
  assertWork(driver.host, result, identity, 'synced', 'grant');
  const { platformConnections, syncPushes, unexpected } = await driver.observed();
  const named = unexpected && unexpected.length > 0 ? `: ${unexpected.join('; ')}` : '';
  check(driver.host, platformConnections === 0, 'grant', `observed ${platformConnections} unexpected platform connections${named}`);
  check(driver.host, syncPushes === 1, 'grant', `expected one sync push, saw ${syncPushes}`);
  return result;
}
