import type { Command } from "commander";
import type { GatewayCallerOpts } from "../gateway-caller.js";

export type GatewayRpcOpts = GatewayCallerOpts;

export const gatewayCallOpts = (cmd: Command) =>
  cmd
    .option("--url <url>", "Gateway WebSocket URL (defaults to gateway.remote.url when configured)")
    .option("--token <token>", "Gateway token (if required)")
    .option("--password <password>", "Gateway password (password auth)")
    .option("--timeout <ms>", "Timeout in ms", "10000")
    .option("--expect-final", "Wait for final response (agent)", false)
    .option("--json", "Output JSON", false);

export { callGatewayFromCli as callGatewayCli } from "../gateway-rpc.js";
