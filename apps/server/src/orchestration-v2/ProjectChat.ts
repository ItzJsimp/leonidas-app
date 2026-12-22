import type { ProjectId, ThreadId } from "@t3tools/contracts";
import * as KeyedLock from "@t3tools/shared/KeyedLock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import * as ServerConfig from "../config.ts";
import * as ServerSettings from "../serverSettings.ts";
import { ProjectionStoreV2 } from "./ProjectionStore.ts";
import * as ProjectStore from "./ProjectStore.ts";

/** One Project chat per project: which chat becomes it, and the guard that keeps it single. */
export const makeProjectChats = Effect.gen(function* () {
  const projectionStore = yield* ProjectionStoreV2;
  const projects = yield* ProjectStore.ProjectStoreV2;
  const serverSettings = yield* ServerSettings.ServerSettingsService;
  const config = yield* Effect.serviceOption(ServerConfig.ServerConfig);
  const path = yield* Path.Path;
  const lock = yield* KeyedLock.make<ProjectId>();

  // Scratch holds chats with no project, so none of them is a Project chat.
  const isScratch = (projectId: ProjectId) =>
    Option.isNone(config)
      ? Effect.succeed(false)
      : projects
          .get(projectId)
          .pipe(
            Effect.map(
              Option.exists(
                (project) =>
                  path.resolve(project.workspaceRoot) ===
                  path.resolve(config.value.baseDir, "scratch"),
              ),
            ),
          );

  /** True when this is a user's first message to a project that has no Project chat. */
  const isFirstTalk = Effect.fn("ProjectChat.isFirstTalk")(
    function* (threadId: ThreadId) {
      if (!(yield* serverSettings.getSettings).projectChatEnabled) return false;
      const thread = yield* projectionStore.getThread(threadId);
      if (
        thread.projectChat === true ||
        thread.role != null ||
        thread.attachedSubagent != null ||
        thread.lineage.parentThreadId !== null ||
        thread.forkedFrom !== null
      )
        return false;
      if ((yield* projectionStore.getProjectChatId(thread.projectId)) !== null) return false;
      const { messages } = yield* projectionStore.getThreadRecords(threadId, ["messages"]);
      if (messages.filter((message) => message.role === "user").length > 1) return false;
      return !(yield* isScratch(thread.projectId));
    },
    (effect, threadId) =>
      effect.pipe(
        Effect.catch((cause) =>
          Effect.logWarning("project chat check failed", { threadId, cause }).pipe(
            Effect.as(false),
          ),
        ),
      ),
  );

  /** Run `dispatch` (which flags `threadId`) only while its project has no other Project chat. */
  const claim = Effect.fn("ProjectChat.claim")(function* <A, E, R, Refusal>(
    threadId: ThreadId,
    refuse: (cause: unknown) => Refusal,
    dispatch: Effect.Effect<A, E, R>,
  ) {
    const { projectId } = yield* projectionStore.getThread(threadId).pipe(Effect.mapError(refuse));
    return yield* lock.withLock(
      projectId,
      Effect.gen(function* () {
        const current = yield* projectionStore
          .getProjectChatId(projectId)
          .pipe(Effect.mapError(refuse));
        if (current !== null && current !== threadId)
          return yield* Effect.fail(refuse("This project already has a Project chat."));
        return yield* dispatch;
      }),
    );
  });

  return { isFirstTalk, claim };
});
