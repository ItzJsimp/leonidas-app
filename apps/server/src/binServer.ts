import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Command } from "effect/cli";

import * as NetService from "@t3tools/shared/Net";
import packageJson from "../package.json" with { type: "json" };
import { sharedServerCommandFlags } from "./cli/config.ts";
import { runDefaultServerCommand, serveCommand, startCommand } from "./cli/server.ts";
import { extendConnectionAttemptTimeout, keepOutboundFetchOnHttp1 } from "./outboundHttp.ts";

const layerServerCliRuntime = Layer.mergeAll(NodeServices.layer, NetService.layer);

const serverCli = Command.make("t3", { ...sharedServerCommandFlags }).pipe(
  Command.withDescription("Run the Leonidas server."),
  Command.withHandler(runDefaultServerCommand),
  Command.withSubcommands([startCommand, serveCommand]),
);

export function runServerCli() {
  extendConnectionAttemptTimeout();
  keepOutboundFetchOnHttp1();
  Command.run(serverCli, { version: packageJson.version }).pipe(
    Effect.scoped,
    Effect.provide(layerServerCliRuntime),
    NodeRuntime.runMain,
  );
}
