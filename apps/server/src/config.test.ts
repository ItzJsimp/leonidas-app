import * as OtelEnvironment from "@t3tools/shared/otelEnvironment";
import { assert, describe, it } from "@effect/vitest";

import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as ConfigProvider from "effect/ConfigProvider";
import * as FileSystem from "effect/FileSystem";

import * as ServerConfig from "./config.ts";

describe("resolveStaticDir", () => {
  const withEnv = (env: Record<string, string>) =>
    Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env })));

  it.effect("serves the folder named by LEONIDAS_WEB_DIST when it holds an index.html", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const dir = yield* fs.makeTempDirectoryScoped({ prefix: "leonidas-web-dist-" });
      yield* fs.writeFileString(`${dir}/index.html`, "<html></html>");
      const resolved = yield* ServerConfig.resolveStaticDir().pipe(
        withEnv({ LEONIDAS_WEB_DIST: dir }),
      );
      assert.isTrue(
        resolved?.replaceAll("\\", "/").endsWith(dir.replaceAll("\\", "/").split("/").pop()!),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  it.effect("ignores LEONIDAS_WEB_DIST when the folder has no index.html", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const dir = yield* fs.makeTempDirectoryScoped({ prefix: "leonidas-web-dist-empty-" });
      const resolved = yield* ServerConfig.resolveStaticDir().pipe(
        withEnv({ LEONIDAS_WEB_DIST: dir }),
      );
      assert.notInclude(resolved ?? "", "leonidas-web-dist-empty-");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );
});

describe("otlpResource", () => {
  const resource = (resourceAttributes: Record<string, string>) =>
    ServerConfig.otlpResource(
      { mode: "web", otelEnvironment: { ...OtelEnvironment.none, resourceAttributes } },
      "box-1",
    );

  it("names the host, unless OTEL_RESOURCE_ATTRIBUTES already does", () => {
    assert.equal(resource({}).attributes["host.name"], "box-1");
    assert.equal(resource({ "host.name": "from-env" }).attributes["host.name"], "from-env");
    assert.equal(resource({ "host.name": "" }).attributes["host.name"], "box-1");
  });
});
