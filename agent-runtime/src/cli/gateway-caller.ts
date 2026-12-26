import { callGateway } from "../gateway/call.js";
import { GATEWAY_CLIENT_MODES, GATEWAY_CLIENT_NAMES } from "../utils/message-channel.js";
import { withProgress } from "./progress.js";

/** The gateway options shared by the CLI commands, as commander parses them. */
export type GatewayCallerOpts = {
  url?: string;
  token?: string;
  password?: string;
  timeout?: string;
  expectFinal?: boolean;
  json?: boolean;
};

type GatewayCallerOverrides = {
  expectFinal?: boolean;
  /** Default: shown unless the command prints JSON. */
  progress?: boolean;
  /** Replaces `opts.timeout`. */
  transportTimeoutMs?: number;
};

/** A gateway RPC call for one CLI area, whose name labels the progress line. */
export function createGatewayCaller(area: string) {
  return async (
    method: string,
    opts: GatewayCallerOpts,
    params?: unknown,
    overrides?: GatewayCallerOverrides,
  ) =>
    await withProgress(
      {
        label: `${area} ${method}`,
        indeterminate: true,
        enabled: overrides?.progress ?? opts.json !== true,
      },
      async () =>
        await callGateway({
          url: opts.url,
          token: opts.token,
          password: opts.password,
          method,
          params,
          expectFinal: overrides?.expectFinal ?? opts.expectFinal,
          timeoutMs: overrides?.transportTimeoutMs ?? Number(opts.timeout ?? 10_000),
          clientName: GATEWAY_CLIENT_NAMES.CLI,
          mode: GATEWAY_CLIENT_MODES.CLI,
        }),
    );
}
