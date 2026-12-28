import { TaskBoardReadError } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import type * as ProjectService from "../project/ProjectService.ts";

/** Every project of this server, as the task board and the workspace calls take them. */
export const readTaskBoardProjects = (projectService: ProjectService.ProjectService["Service"]) =>
  projectService.snapshot.pipe(
    Effect.map((snapshot) => snapshot.projects),
    Effect.mapError((cause) => new TaskBoardReadError({ reason: "project_not_found", cause })),
  );
