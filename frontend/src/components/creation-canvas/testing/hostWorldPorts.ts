import { vi } from 'vitest';
import type { HostOffice, HostWorldPorts } from '@builderforce/knowledge-graph-view';

/** A host's part of the office: no old office in the opened folder unless a test says so. */
export const hostOffice = (over: Partial<HostOffice> = {}): HostOffice => ({
  files: { download: vi.fn(), openDesign: vi.fn(async () => null), saveFile: vi.fn() },
  keepsAPlace: () => true, readFolder: vi.fn(async () => null), settleFolder: vi.fn(async () => undefined), ...over,
});

/** The ports of a host that draws the World itself. */
export const hostWorldPorts = (over: Partial<HostWorldPorts> = {}): HostWorldPorts =>
  ({ publish: vi.fn<HostWorldPorts['publish']>(), setGround: vi.fn(), setBox: vi.fn(), openChat: vi.fn(), onGone: vi.fn(), askBrain: vi.fn(), office: hostOffice(), ...over });
