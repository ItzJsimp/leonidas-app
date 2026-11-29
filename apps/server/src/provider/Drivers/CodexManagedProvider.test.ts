// @effect-diagnostics nodeBuiltinImport:off
import * as NodePath from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import { EnvironmentId, ProviderInstanceId } from "@t3tools/contracts";
import * as IdAllocator from "@t3tools/provider-core/server/IdAllocator";
import * as McpProviderSessions from "@t3tools/provider-core/server/McpProviderSessions";
import * as ProviderEventLoggers from "@t3tools/provider-core/server/ProviderEventLoggers";
import * as ProviderLatestVersions from "@t3tools/provider-core/server/ProviderLatestVersions";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import { HttpClient } from "effect/http";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as ServerSecretStore from "../../auth/ServerSecretStore.ts";
import * as BackgroundPolicy from "../../background/BackgroundPolicy.ts";
import * as ServerConfig from "../../config.ts";
import * as ServerEnvironment from "../../environment/ServerEnvironment.ts";
import * as CodexAdapterV2 from "../../orchestration-v2/Adapters/CodexAdapterV2.ts";
import * as ServerSettings from "../../serverSettings.ts";
import * as CodexInstallation from "../CodexInstallation.ts";
import { CORE_SKILLS_MANIFEST_FILE, CORE_SKILLS_STAGING_DIR } from "../CoreSkillLinks.ts";
import * as ModelManifest from "../ModelManifest.ts";
import * as ProviderHostLive from "../ProviderHostLive.ts";
import * as ResetCreditCoordinator from "../resetCreditCoordinator.ts";
import { CodexDriver } from "./CodexDriver.ts";

const layerDeps = ServerConfig.layerTest(process.cwd(), {
  prefix: "t3-codex-managed-provider-",
}).pipe(
  Layer.provideMerge(NodeServices.layer),
  Layer.provideMerge(IdAllocator.layer),
  Layer.provideMerge(McpProviderSessions.layer),
  Layer.provideMerge(
    Layer.mock(CodexAdapterV2.CodexAppServerClientFactory)({
      open: () => Effect.die("Core-skill sync test must not open a Codex session"),
    }),
  ),
  Layer.provideMerge(
    Layer.mock(CodexInstallation.CodexInstallation)({
      managedDirectory: "unused-managed-installation",
      resolve: () =>
        Effect.fail(
          new CodexInstallation.CodexInstallationError({
            operation: "resolve",
            detail: "Not installed in test",
          }),
        ),
    }),
  ),
  Layer.provideMerge(Layer.mock(ServerSecretStore.ServerSecretStore)({})),
  Layer.provideMerge(
    Layer.succeed(ServerEnvironment.ServerEnvironmentIdentity, {
      getEnvironmentId: Effect.succeed(EnvironmentId.make("00000000-0000-4000-8000-000000000001")),
    }),
  ),
  Layer.provideMerge(ServerSettings.layerTest()),
  Layer.provideMerge(ModelManifest.layerTest),
  Layer.provideMerge(ResetCreditCoordinator.layerTest),
  Layer.provideMerge(
    Layer.mock(BackgroundPolicy.BackgroundPolicy)({
      shouldRunScopeWork: () => Effect.succeed(false),
    }),
  ),
  Layer.provideMerge(
    Layer.succeed(
      ProviderEventLoggers.ProviderEventLoggers,
      ProviderEventLoggers.NoOpProviderEventLoggers,
    ),
  ),
  Layer.provideMerge(ProviderLatestVersions.layer),
  Layer.provideMerge(
    Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make(() => Effect.die("Core-skill sync test must not make an HTTP request")),
    ),
  ),
  Layer.provideMerge(
    Layer.succeed(
      ChildProcessSpawner.ChildProcessSpawner,
      ChildProcessSpawner.make(() =>
        Effect.die("Core-skill sync test must not spawn a child process"),
      ),
    ),
  ),
);

const layerTest = ProviderHostLive.layer.pipe(Layer.provideMerge(layerDeps));

const makeSkillFixture = Effect.fn("makeSkillFixture")(function* (prefix: string) {
  const fs = yield* FileSystem.FileSystem;
  const root = yield* fs.makeTempDirectoryScoped({ prefix });
  const pluginDir = NodePath.join(root, "core-skills-plugin");
  const sourceSkill = NodePath.join(pluginDir, "skills", "alpha", "SKILL.md");
  yield* fs.makeDirectory(NodePath.dirname(sourceSkill), { recursive: true });
  yield* fs.writeFileString(sourceSkill, "alpha core skill");
  const sharedHome = NodePath.join(root, "shared-codex-home");
  return { fs, pluginDir, sharedHome };
});

describe("CodexManagedProvider core-skill sync", () => {
  it.live("syncs core skills into the shared home, not the shadow home, when enabled", () =>
    Effect.gen(function* () {
      const { fs, pluginDir, sharedHome } = yield* makeSkillFixture("t3-codex-managed-skills-");

      const instance = yield* CodexDriver.create({
        instanceId: ProviderInstanceId.make("enabled-managed-skills"),
        displayName: "Managed skills account",
        enabled: true,
        environment: [],
        config: {
          ...CodexDriver.defaultConfig(),
          setupMode: "managed",
          homePath: sharedHome,
        },
      }).pipe(
        Effect.provideService(HostProcess.Environment, {
          LEONIDAS_CORE_SKILLS_PLUGIN_DIR: pluginDir,
        }),
      );

      const installedSkill = NodePath.join(sharedHome, "skills", "alpha", "SKILL.md");
      const manifestFile = NodePath.join(sharedHome, "skills", CORE_SKILLS_MANIFEST_FILE);
      const stagingDir = NodePath.join(sharedHome, CORE_SKILLS_STAGING_DIR);

      let synced = false;
      for (let attempt = 0; attempt < 200; attempt += 1) {
        if (
          (yield* fs.exists(installedSkill)) &&
          (yield* fs.exists(manifestFile)) &&
          !(yield* fs.exists(stagingDir))
        ) {
          synced = true;
          break;
        }
        yield* Effect.sleep("10 millis");
      }
      expect(synced).toBe(true);

      const snapshot = yield* instance.snapshot.getSnapshot;
      const shadowHome = snapshot.runtimePaths?.shadowHomePath;
      expect(snapshot.runtimePaths?.homePath).toBe(sharedHome);
      expect(shadowHome).toBeTruthy();
      expect(shadowHome).not.toBe(sharedHome);
      expect(yield* fs.readFileString(installedSkill)).toBe("alpha core skill");
      const manifest = JSON.parse(yield* fs.readFileString(manifestFile));
      expect(Object.keys(manifest.skills)).toEqual(["alpha"]);
      expect(yield* fs.exists(shadowHome!)).toBe(false);
      expect(yield* fs.exists(NodePath.join(shadowHome!, "skills"))).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(layerTest)),
  );

  it.live("writes no core skills when disabled", () =>
    Effect.gen(function* () {
      const { fs, pluginDir, sharedHome } = yield* makeSkillFixture(
        "t3-codex-managed-skills-disabled-",
      );

      const instance = yield* CodexDriver.create({
        instanceId: ProviderInstanceId.make("disabled-managed-skills"),
        displayName: "Disabled managed skills account",
        enabled: false,
        environment: [],
        config: {
          ...CodexDriver.defaultConfig(),
          setupMode: "managed",
          homePath: sharedHome,
        },
      }).pipe(
        Effect.provideService(HostProcess.Environment, {
          LEONIDAS_CORE_SKILLS_PLUGIN_DIR: pluginDir,
        }),
      );

      const snapshot = yield* instance.snapshot.refresh;
      expect(snapshot.enabled).toBe(false);
      yield* Effect.sleep("100 millis");
      expect(yield* fs.exists(sharedHome)).toBe(false);
      expect(yield* fs.exists(NodePath.join(sharedHome, "skills"))).toBe(false);
      expect(yield* fs.exists(snapshot.runtimePaths!.shadowHomePath!)).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(layerTest)),
  );
});
