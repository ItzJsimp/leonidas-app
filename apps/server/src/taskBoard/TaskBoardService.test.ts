// @effect-diagnostics nodeBuiltinImport:off globalDate:off - temp AIOS folders are plain Node fixtures.
import { expect, it } from "@effect/vitest";
import type { Project, TaskBoardTask } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as ProcessRunner from "../processRunner.ts";
import * as TaskBoardService from "./TaskBoardService.ts";
import { ServerConfig } from "../config.ts";

const issue = {
  number: 12,
  title: "Build the board",
  url: "https://github.com/ItzJsimp/leonidas-code/issues/12",
  updatedAt: "2026-10-10T12:00:00Z",
  labels: [{ name: "feature" }],
  assignees: [{ login: "vMobxAi" }],
};

const output = (stdout: string, code = 0, stderr = ""): ProcessRunner.ProcessRunOutput => ({
  stdout,
  stderr,
  code: code as ProcessRunner.ProcessRunOutput["code"],
  timedOut: false,
  stdoutTruncated: false,
  stderrTruncated: false,
  stdoutInvalidUtf8: false,
  stderrInvalidUtf8: false,
});

const boardProject = {
  id: "project-board",
  title: "Leonidas",
  workspaceRoot: "D:/leonidas-code",
  repositoryIdentity: {
    canonicalKey: "github.com/ItzJsimp/leonidas-code",
    locator: {
      source: "git-remote",
      remoteName: "origin",
      remoteUrl: "https://github.com/ItzJsimp/leonidas-code.git",
    },
    provider: "github",
    displayName: "ItzJsimp/leonidas-code",
    owner: "ItzJsimp",
    name: "leonidas-code",
  },
} as Project;

// Counts issue reads and records every write; branch lookups are answered so persist can complete.
const boardRunner = (
  onIssueRead: () => void,
  issueResponse = output(JSON.stringify([issue])),
  onWrite: (args: ReadonlyArray<string>) => void = () => {},
) =>
  ProcessRunner.ProcessRunner.of({
    run: (input) =>
      Effect.gen(function* () {
        if (input.args.some((arg) => arg.includes("matching-refs"))) return output("[]");
        if (input.args[1] === "repos/ItzJsimp/leonidas-code") {
          return output(JSON.stringify({ default_branch: "main" }));
        }
        if (
          input.args.some((arg) => arg.startsWith("repos/ItzJsimp/leonidas-code/git/ref/heads/"))
        ) {
          return output(JSON.stringify({ object: { sha: "abc123" } }));
        }
        if (input.args.includes("PUT") || input.args.includes("POST")) {
          // Writes carry their body on stdin; tests read it as a `content=` argument.
          const body = input.stdin ? (JSON.parse(input.stdin) as { content: string }) : null;
          onWrite(body ? [...input.args, `content=${body.content}`] : input.args);
          return output("{}");
        }
        onIssueRead();
        yield* Effect.yieldNow;
        return issueResponse;
      }),
  });

const boardLayer = (runner: ReturnType<typeof boardRunner>) =>
  TaskBoardService.layer.pipe(Layer.provide(Layer.succeed(ProcessRunner.ProcessRunner, runner)));

it.effect("reads a shared board branch with GET despite the ref field", () => {
  let contentsReads = 0;
  const runner = ProcessRunner.ProcessRunner.of({
    run: (input) =>
      Effect.sync(() => {
        const endpoint = input.args[1] ?? "";
        if (endpoint.includes("matching-refs")) {
          return output(JSON.stringify([{ ref: `refs/heads/${endpoint.split("/heads/")[1]}` }]));
        }
        if (endpoint.includes("/contents/")) {
          contentsReads++;
          expect(input.args).toEqual(expect.arrayContaining(["--method", "GET"]));
          return output(
            JSON.stringify({
              content: Buffer.from(JSON.stringify({ version: 1, tasks: [] })).toString("base64"),
              sha: "board-sha",
            }),
          );
        }
        return output("[]");
      }),
  });
  return Effect.gen(function* () {
    const board = yield* TaskBoardService.TaskBoardService;
    expect((yield* board.list(boardProject)).tasks).toHaveLength(0);
    expect(contentsReads).toBe(1);
  }).pipe(Effect.provide(boardLayer(runner)));
});

it.effect.each([
  [
    "reports disabled Issues explicitly",
    output("", 1, "the repository has disabled issues"),
    "issues_disabled",
  ],
  [
    "reports GitHub failures without exposing stderr",
    output("", 1, "sensitive provider response"),
    "request_failed",
  ],
  ["rejects malformed GitHub JSON", output("not json"), "invalid_response"],
  ["rejects malformed issue records", output(JSON.stringify([{ number: -1 }])), "invalid_response"],
] as const)("%s", ([_name, response, reason]) =>
  Effect.gen(function* () {
    const board = yield* TaskBoardService.TaskBoardService;
    const result = yield* Effect.result(board.list(boardProject));
    expect(result._tag).toBe("Failure");
    if (result._tag === "Failure") {
      expect(result.failure.reason).toBe(reason);
      expect(result.failure.message).not.toContain("sensitive provider response");
    }
  }).pipe(Effect.provide(boardLayer(boardRunner(() => {}, response)))),
);

it.effect("shares one GitHub read between concurrent board loads", () => {
  let issueReads = 0;
  return Effect.gen(function* () {
    const board = yield* TaskBoardService.TaskBoardService;
    yield* Effect.all(
      [board.list(boardProject), board.list(boardProject), board.list(boardProject)],
      {
        concurrency: "unbounded",
      },
    );
    expect(issueReads).toBe(1);
  }).pipe(Effect.provide(boardLayer(boardRunner(() => issueReads++))));
});

it.effect("reuses a successful board read for five seconds", () => {
  let issueReads = 0;
  return Effect.gen(function* () {
    const board = yield* TaskBoardService.TaskBoardService;
    yield* board.list(boardProject);
    yield* board.list(boardProject);
    expect(issueReads).toBe(1);
    yield* TestClock.adjust("4 seconds");
    yield* board.list(boardProject);
    expect(issueReads).toBe(1);
    yield* TestClock.adjust("2 seconds");
    yield* board.list(boardProject);
    expect(issueReads).toBe(2);
  }).pipe(Effect.provide(boardLayer(boardRunner(() => issueReads++))));
});

it.effect("backs off repeated failed board reads: 10 s, then 20 s", () => {
  let issueReads = 0;
  const failure = output("", 1, "request_failed");
  return Effect.gen(function* () {
    const board = yield* TaskBoardService.TaskBoardService;
    expect((yield* Effect.result(board.list(boardProject)))._tag).toBe("Failure");
    expect(issueReads).toBe(1);
    yield* TestClock.adjust("9 seconds");
    expect((yield* Effect.result(board.list(boardProject)))._tag).toBe("Failure");
    expect(issueReads).toBe(1);
    yield* TestClock.adjust("1 second");
    expect((yield* Effect.result(board.list(boardProject)))._tag).toBe("Failure");
    expect(issueReads).toBe(2);
    yield* TestClock.adjust("19 seconds");
    yield* Effect.result(board.list(boardProject));
    expect(issueReads).toBe(2);
    yield* TestClock.adjust("1 second");
    yield* Effect.result(board.list(boardProject));
    expect(issueReads).toBe(3);
  }).pipe(Effect.provide(boardLayer(boardRunner(() => issueReads++, failure))));
});

it.effect("drops the cached board after a write so the next load reads GitHub", () => {
  let issueReads = 0;
  return Effect.gen(function* () {
    const board = yield* TaskBoardService.TaskBoardService;
    yield* board.list(boardProject);
    yield* board.create(boardProject, {
      projectId: boardProject.id,
      actor: "Jake",
      title: "Second task",
    });
    const beforeList = issueReads;
    yield* board.list(boardProject);
    expect(issueReads).toBe(beforeList + 1);
  }).pipe(Effect.provide(boardLayer(boardRunner(() => issueReads++))));
});

// A throwaway AIOS: tasks/ holds the cards and projects/leonidas-code is the Leonidas project folder.
const withAios = <A, E, R>(
  cards: Readonly<Record<string, string>>,
  use: (root: string, project: Project) => Effect.Effect<A, E, R>,
) =>
  Effect.acquireUseRelease(
    Effect.sync(() => {
      const root = NodeFS.realpathSync(
        NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "aios-board-")),
      );
      NodeFS.mkdirSync(NodePath.join(root, "tasks"), { recursive: true });
      NodeFS.mkdirSync(NodePath.join(root, "projects", "leonidas-code"), { recursive: true });
      for (const [name, contents] of Object.entries(cards)) {
        NodeFS.writeFileSync(NodePath.join(root, "tasks", name), contents);
      }
      const previous = process.env.LEONIDAS_AIOS_ROOT;
      process.env.LEONIDAS_AIOS_ROOT = root;
      return { root, previous };
    }),
    ({ root }) =>
      use(root, {
        ...boardProject,
        workspaceRoot: NodePath.join(root, "projects", "leonidas-code"),
      } as Project),
    ({ root, previous }) =>
      Effect.sync(() => {
        if (previous === undefined) delete process.env.LEONIDAS_AIOS_ROOT;
        else process.env.LEONIDAS_AIOS_ROOT = previous;
        NodeFS.rmSync(root, { recursive: true, force: true });
      }),
  );

const cardFile = (id: string, name: string, extra = "") =>
  `---\ntype: task\nid: ${id}\nname: "${name}"\nstatus: "Not started"\npriority: "High"\nproject: "leonidas-code"\n${extra}---\n# ${name}\n`;

const noGithub = boardRunner(() => {});

type Answer = Parameters<
  TaskBoardService.TaskBoardService["Service"]["requestAnswer"]
>[0]["answer"];

const requestCard = (request: string | null, body = "") =>
  cardFile("task-ask", "Ask", request === null ? "" : `request: ${request}\n`).trimEnd() +
  `\n${body}`;

// Answers one request card and returns the result, the error reason and the card file text.
const answerRequest = (request: string | null, answer: Answer, body = "") =>
  withAios({ "ask.md": requestCard(request, body) }, (root, project) =>
    Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      const exit = yield* Effect.exit(
        board.requestAnswer({ taskId: "task-ask", actor: "Jake", answer }, [project]),
      );
      const text = NodeFS.readFileSync(NodePath.join(root, "tasks", "ask.md"), "utf8");
      return { exit, text };
    }).pipe(
      Effect.provide(
        boardLayer(noGithub).pipe(
          Layer.provide(
            Layer.succeed(ServerConfig, {
              stateDir: NodePath.join(root, "native-state"),
            } as ServerConfig["Service"]),
          ),
        ),
      ),
    ),
  );

it.effect("drops the old proof when work is sent back", () =>
  answerRequest("review\nverified: true", { action: "sendBack", note: "redo" }).pipe(
    Effect.map(({ text }) => expect(text).not.toMatch(/^verified:/m)),
  ),
);

const reasonOf = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit) ? JSON.stringify(exit) : "";

const validAnswers: ReadonlyArray<readonly [string, Answer, string, string]> = [
  ["approval", { action: "approve", note: "ok" }, "in_progress", "approved - ok"],
  ["approval", { action: "deny", note: "no" }, "blocked", "denied - no"],
  ["question", { action: "answer", text: "blue" }, "in_progress", "answered - blue"],
  ["manual", { action: "markDone" }, "in_progress", "marked done"],
  ["review", { action: "accept" }, "done", "accepted"],
  ["review", { action: "sendBack", note: "redo" }, "in_progress", "sent back - redo"],
];

it.effect.each(validAnswers)("answers a request: %j", ([kind, answer, status, words]) =>
  answerRequest(kind, answer).pipe(
    Effect.map(({ exit, text }) => {
      expect(exit._tag).toBe("Success");
      if (exit._tag === "Success") {
        expect(exit.value.status).toBe(status);
        expect(exit.value.request).toBeUndefined();
      }
      expect(text).not.toMatch(/^request:/m);
      expect(text).toContain(words);
      expect(text).toMatch(/- \d{4}-\d{2}-\d{2} \d{2}:\d{2} Jake: /);
      expect(/^bounces: 1$/m.test(text)).toBe(answer.action === "sendBack");
    }),
  ),
);

it.effect("refuses an action that does not fit the request kind", () =>
  answerRequest("question", { action: "approve" }).pipe(
    Effect.map(({ exit, text }) => {
      expect(reasonOf(exit)).toContain("invalid_request");
      expect(text).toMatch(/^request: question$/m);
    }),
  ),
);

it.effect("refuses a card with no request", () =>
  answerRequest(null, { action: "approve" }).pipe(
    Effect.map(({ exit }) => expect(reasonOf(exit)).toContain("invalid_request")),
  ),
);

it.effect("refuses a denial without a note", () =>
  answerRequest("approval", { action: "deny", note: " " }).pipe(
    Effect.map(({ exit, text }) => {
      expect(reasonOf(exit)).toContain("invalid_request");
      expect(text).toMatch(/^request: approval$/m);
    }),
  ),
);

const unchecked = "\n## Done when\n\n- [ ] It works\n";

it.effect("refuses to accept a failed claim without a reason", () =>
  answerRequest("review", { action: "accept" }, unchecked).pipe(
    Effect.map(({ exit, text }) => {
      expect(reasonOf(exit)).toContain("invalid_request");
      expect(text).toMatch(/^request: review$/m);
    }),
  ),
);

it.effect("accepts a failed claim when a reason is given", () =>
  answerRequest("review", { action: "accept", reason: "good enough" }, unchecked).pipe(
    Effect.map(({ exit, text }) => {
      expect(exit._tag).toBe("Success");
      expect(text).toContain("accepted with a failed claim - good enough");
      expect(text).not.toMatch(/^request:/m);
    }),
  ),
);

it.effect("shares fork tasks with the origin repository instead of upstream", () =>
  withAios({ "one.md": cardFile("task-one", "First card") }, (_root, project) => {
    const fork = {
      ...project,
      repositoryIdentity: {
        ...project.repositoryIdentity!,
        owner: "pingdotgg",
        name: "t3code",
        canonicalKey: "github.com/pingdotgg/t3code",
        origin: { canonicalKey: "github.com/ItzJsimp/leonidas-code" },
      },
    };
    const writes: ReadonlyArray<string>[] = [];
    return Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      const workspace = yield* board.workspace([fork]);
      expect(workspace.projects.find((entry) => entry.slug === "leonidas-code")?.repository).toBe(
        "ItzJsimp/leonidas-code",
      );
      yield* board.share(fork, { projectId: fork.id, shared: true, actor: "Jake" });
      expect(writes.some((args) => args.includes("PUT"))).toBe(true);
      expect(writes.every((args) => !args.some((arg) => arg.includes("pingdotgg")))).toBe(true);
    }).pipe(
      Effect.provide(
        boardLayer(
          boardRunner(
            () => {},
            output("[]"),
            (args) => writes.push(args),
          ),
        ),
      ),
    );
  }),
);

it.effect("replays a saved-item task conversion without creating another task file", () =>
  withAios({}, (_root, project) =>
    Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      const input = {
        title: 'Save quotes: "雪"',
        description: "Prompt\r\n---\nBody",
        actor: "Mob",
        idempotencyKey: "saved-conversion:one",
        projectId: project.id,
      };
      const first = yield* board.cardCreate(input, [project]);
      const second = yield* board.cardCreate(input, [project]);
      expect(second.id).toBe(first.id);
      expect(first.projectSlug).toBe("leonidas-code");
      expect((yield* board.workspace([project])).tasks).toHaveLength(1);
    }).pipe(Effect.provide(boardLayer(noGithub))),
  ),
);

it.effect("publishes native tasks through the existing shared project board", () => {
  const writes: ReadonlyArray<string>[] = [];
  return withAios({}, (root, project) => {
    const stateDir = NodePath.join(root, "native-state");
    return Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      const task = yield* board.cardCreate(
        {
          title: "Native shared task",
          actor: "Jake",
          projectSlug: "leonidas-code",
          due: "2026-10-13",
        },
        [project],
      );
      yield* board.share(project, {
        projectId: project.id,
        taskIds: [task.id],
        shared: true,
        actor: "Jake",
      });
      const content = writes
        .find((args) => args.includes("PUT"))
        ?.find((arg) => arg.startsWith("content="));
      const published = JSON.parse(
        Buffer.from(content!.slice("content=".length), "base64").toString("utf8"),
      );
      expect(published.tasks).toHaveLength(1);
      expect(published.tasks[0]).toMatchObject({ id: task.id, shared: true, due: "2026-10-13" });
      expect(published.tasks[0]).not.toHaveProperty("sourceRoot");
      expect(
        (yield* board.workspace([project])).tasks.find((item) => item.id === task.id)?.shared,
      ).toBe(true);
    }).pipe(
      Effect.provide(
        boardLayer(
          boardRunner(
            () => {},
            output("[]"),
            (args) => writes.push(args),
          ),
        ).pipe(Layer.provide(Layer.succeed(ServerConfig, { stateDir } as ServerConfig["Service"]))),
      ),
    );
  });
});

it.effect("writes a new task into the AIOS tasks folder next to imported cards", () =>
  withAios({ "plan.md": cardFile("task-plan-the-day", "Plan the day") }, (root, project) => {
    const stateDir = NodePath.join(root, "native-state");
    return Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      const created = yield* board.cardCreate({ title: "Call the dentist", actor: "Jake" }, [
        project,
      ]);
      expect(created.sourceRoot).toBe(root);
      expect(NodeFS.readdirSync(NodePath.join(root, "tasks")).toSorted()).toEqual([
        "call-the-dentist.md",
        "plan.md",
      ]);
      expect(NodeFS.existsSync(NodePath.join(stateDir, "task-board", "tasks"))).toBe(false);
      const imported = yield* board.cardUpdate(
        { taskId: "task-plan-the-day", actor: "Jake", due: "2026-10-13" },
        [project],
      );
      expect(imported.due).toBe("2026-10-13");
      const workspace = yield* board.workspace([project]);
      expect(workspace.tasks.map((item) => item.id)).toContain(created.id);
      expect(workspace.tasks).toHaveLength(2);
    }).pipe(
      Effect.provide(
        boardLayer(noGithub).pipe(
          Layer.provide(Layer.succeed(ServerConfig, { stateDir } as ServerConfig["Service"])),
        ),
      ),
    );
  }),
);

it.effect("owns native tasks without an AIOS and persists dates, completion and reopening", () =>
  Effect.acquireUseRelease(
    Effect.sync(() => NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "leonidas tasks café-"))),
    (stateDir) =>
      Effect.gen(function* () {
        const board = yield* TaskBoardService.TaskBoardService;
        const created = yield* board.cardCreate(
          { title: "Plan the day", actor: "Jake", due: "2026-10-12", projectSlug: "personal-work" },
          [],
        );
        expect(created.due).toBe("2026-10-12");
        const listed = yield* board.workspace([]);
        expect(listed.tasks.map((item) => item.id)).toContain(created.id);
        expect(listed.aiosRoot).toBeNull();
        expect(listed.projects).toContainEqual(
          expect.objectContaining({ slug: "personal-work", projectId: null }),
        );
        const done = yield* board.cardUpdate(
          { taskId: created.id, actor: "Jake", status: "done", due: null },
          [],
        );
        expect(done.status).toBe("done");
        expect(done.due).toBeNull();
        const reopened = yield* board.cardUpdate(
          { taskId: created.id, actor: "Jake", status: "todo" },
          [],
        );
        expect(reopened.completedAt).toBeNull();
        expect(NodeFS.readdirSync(NodePath.join(stateDir, "task-board", "tasks"))).toHaveLength(1);
      }).pipe(
        Effect.provide(
          boardLayer(noGithub).pipe(
            Layer.provide(Layer.succeed(ServerConfig, { stateDir } as ServerConfig["Service"])),
          ),
        ),
      ),
    (stateDir) => Effect.sync(() => NodeFS.rmSync(stateDir, { recursive: true, force: true })),
  ),
);

it.effect("creates a native card with status, assignee, due, gates and the override flag", () =>
  Effect.acquireUseRelease(
    Effect.sync(() => NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "leonidas tasks create-"))),
    (stateDir) =>
      Effect.gen(function* () {
        const board = yield* TaskBoardService.TaskBoardService;
        const created = yield* board.cardCreate(
          {
            title: "Speed up search",
            actor: "Jake",
            status: "in_progress",
            assignee: "Sam",
            due: "2026-12-30",
            gates: ["`vp test run a.test.ts` exits 0", "Search feels faster"],
            overrideCheck: true,
          },
          [],
        );
        expect(created.status).toBe("in_progress");
        expect(created.assignee).toBe("Sam");
        expect(created.due).toBe("2026-12-30");
        expect(created.checkFailed).toContain("1 of 2");
        const listed = yield* board.workspace([]);
        expect(listed.aiosRoot).toBeNull();
        expect(listed.tasks.map((item) => item.id)).toContain(created.id);
      }).pipe(
        Effect.provide(
          boardLayer(noGithub).pipe(
            Layer.provide(Layer.succeed(ServerConfig, { stateDir } as ServerConfig["Service"])),
          ),
        ),
      ),
    (stateDir) => Effect.sync(() => NodeFS.rmSync(stateDir, { recursive: true, force: true })),
  ),
);

it.effect("writes the lane from the AIOS gate script and falls back to grill", () =>
  withAios({}, (root, project) => {
    NodeFS.mkdirSync(NodePath.join(root, "scripts"), { recursive: true });
    NodeFS.writeFileSync(NodePath.join(root, "scripts", "Test-TaskGate.ps1"), "# gate\n");
    const calls: Array<ReadonlyArray<string>> = [];
    let stdout = 'log line\n{"file":"x.md","lane":"leonidas"}\n';
    const runner = ProcessRunner.ProcessRunner.of({
      run: (input) =>
        Effect.sync(() => {
          calls.push(input.args);
          return output(stdout);
        }),
    });
    const laneOf = (made: { readonly sourceFile?: string | null | undefined }) =>
      NodeFS.readFileSync(NodePath.join(root, "tasks", made.sourceFile ?? ""), "utf8");
    return Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      const first = yield* board.cardCreate({ title: "Wire the picker", actor: "Jake" }, [project]);
      expect(yield* board.cardLane(first)).toBe("leonidas");
      expect(laneOf(first)).toContain('lane: "leonidas"');
      expect(calls[0]).toContain("-TaskFile");

      // Output the script cannot place gives grill.
      stdout = "no json here";
      const second = yield* board.cardCreate({ title: "Fix the sorter", actor: "Jake" }, [project]);
      expect(yield* board.cardLane(second)).toBe("grill");
      expect(laneOf(second)).toContain('lane: "grill"');

      // A card that failed the create check gets grill and the script does not run.
      const before = calls.length;
      const flagged = yield* board.cardCreate(
        { title: "Speed up search", actor: "Jake", checkFailed: "Add a Done when section." },
        [project],
      );
      expect(yield* board.cardLane(flagged)).toBe("grill");
      expect(calls.length).toBe(before);
    }).pipe(Effect.provide(boardLayer(runner)));
  }),
);

it.effect("creates a card with status, owner, due and Done-when items that pass the check", () =>
  withAios({}, (root, project) =>
    Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      const created = yield* board.cardCreate(
        {
          title: "Make CSV export faster",
          actor: "Jake",
          status: "in_progress",
          assignee: "Sam",
          due: "2026-12-30",
          description: "Context line.",
          gates: [
            "`vp test run csv.test.ts` exits 0",
            "Export of 100000 rows takes under 5 seconds",
          ],
        },
        [project],
      );
      expect(created.status).toBe("in_progress");
      expect(created.assignee).toBe("Sam");
      expect(created.due).toBe("2026-12-30");
      expect(created.checkFailed).toBeUndefined();
      const raw = NodeFS.readFileSync(
        NodePath.join(root, "tasks", "make-csv-export-faster.md"),
        "utf8",
      );
      expect(raw).toContain("## Done when\n\n- [ ] `vp test run csv.test.ts` exits 0");
      expect(raw).not.toContain("## Activity");
    }).pipe(Effect.provide(boardLayer(boardRunner(() => {})))),
  ),
);

it.effect(
  "refuses a failed check, and saves it with a flag and a history line when overridden",
  () =>
    withAios({}, (root, project) =>
      Effect.gen(function* () {
        const board = yield* TaskBoardService.TaskBoardService;
        const input = {
          title: "Speed up search",
          actor: "Jake",
          gates: ["`vp test run a.test.ts` exits 0", "Search feels faster"],
        };
        const refused = yield* board.cardCreate(input, [project]).pipe(Effect.flip);
        expect(refused._tag).toBe("TaskBoardOperationError");
        expect(refused.message).toContain("Make every claim testable");
        expect(NodeFS.existsSync(NodePath.join(root, "tasks", "speed-up-search.md"))).toBe(false);

        const created = yield* board.cardCreate({ ...input, overrideCheck: true }, [project]);
        expect(created.checkFailed).toContain("1 of 2");
        expect(created.history.some((entry) => entry.note?.includes("check skipped"))).toBe(true);
        const raw = NodeFS.readFileSync(NodePath.join(root, "tasks", "speed-up-search.md"), "utf8");
        expect(raw).toContain("check_failed:");
        expect(raw).toContain("## Activity");
      }).pipe(Effect.provide(boardLayer(boardRunner(() => {})))),
    ),
);

it.effect("writes no lane when the AIOS has no gate script", () =>
  withAios({}, (root, project) =>
    Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      const made = yield* board.cardCreate({ title: "Wire the picker", actor: "Jake" }, [project]);
      expect(yield* board.cardLane(made)).toBeNull();
      const raw = NodeFS.readFileSync(NodePath.join(root, "tasks", made.sourceFile ?? ""), "utf8");
      expect(raw).not.toMatch(/^lane:/m);
    }),
  ).pipe(Effect.provide(boardLayer(noGithub))),
);

it.effect("persists native card milestones through create, read, update and clear", () =>
  withAios({}, (root, project) =>
    Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      const created = yield* board.cardCreate(
        { title: "Plan release", actor: "Jake", due: "2026-10-12", milestone: "0.22.0" },
        [project],
      );
      expect(created).toMatchObject({ milestone: "0.22.0", due: "2026-10-12" });
      const changed = yield* board.cardUpdate(
        { taskId: created.id, actor: "Jake", milestone: "1.0.0" },
        [project],
      );
      expect(changed).toMatchObject({ milestone: "1.0.0", due: "2026-10-12" });
      const cleared = yield* board.cardUpdate(
        { taskId: created.id, actor: "Jake", milestone: null },
        [project],
      );
      expect(cleared).toMatchObject({ milestone: null, due: "2026-10-12" });
      expect(
        NodeFS.readFileSync(NodePath.join(root, "tasks", "plan-release.md"), "utf8"),
      ).not.toMatch(/^milestone:/m);
    }),
  ).pipe(Effect.provide(boardLayer(noGithub))),
);

it.effect("loads only valid project roadmaps and uses the workspace project slug", () =>
  withAios({}, (root, project) => {
    const projectRoot = NodePath.join(root, "projects", "leonidas-code");
    const roadmapFile = NodePath.join(projectRoot, "project-roadmap.json");
    const roadmap = {
      projectSlug: "wrong-slug",
      name: "Leonidas",
      currentVersion: "0.22.0",
      targetVersion: "1.0.0",
      releaseDefinition: "Public launch",
      milestones: [
        {
          version: "0.23.0",
          title: "Roadmap",
          goal: "Plan the release",
          tasks: [{ key: "MILESTONE-1", title: "Add milestone", description: "Persist versions" }],
        },
      ],
    };
    NodeFS.writeFileSync(roadmapFile, JSON.stringify(roadmap));
    return Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      const loaded = yield* board.workspace([project]);
      expect(loaded.roadmaps).toMatchObject([{ projectSlug: "leonidas-code", name: "Leonidas" }]);
      NodeFS.writeFileSync(roadmapFile, "not json");
      expect((yield* board.workspace([project])).roadmaps).toEqual([]);
    }).pipe(Effect.provide(boardLayer(noGithub)));
  }),
);

it.effect("sections every AIOS card by project, read from disk without touching GitHub", () => {
  let githubCalls = 0;
  return withAios(
    {
      "one.md": cardFile("task-one", "First card"),
      "two.md": cardFile("task-two", "Second card").replace(
        'project: "leonidas-code"',
        'project: "simplygersi"',
      ),
    },
    (_root, project) =>
      Effect.gen(function* () {
        const board = yield* TaskBoardService.TaskBoardService;
        const workspace = yield* board.workspace([project]);
        expect(workspace.aiosConnected).toBe(true);
        expect(workspace.tasks.map((task) => task.id).sort()).toEqual(["task-one", "task-two"]);
        const section = workspace.projects.find((entry) => entry.slug === "leonidas-code");
        expect(section).toMatchObject({
          total: 1,
          open: 1,
          projectId: "project-board",
          repository: "ItzJsimp/leonidas-code",
        });
        expect(workspace.projects.some((entry) => entry.slug === "simplygersi")).toBe(true);
        expect(githubCalls).toBe(0);
      }),
  ).pipe(Effect.provide(boardLayer(boardRunner(() => githubCalls++))));
});

it.effect("claims a card in place, refuses a second claimant, and lets the holder release it", () =>
  withAios({ "one.md": cardFile("task-one", "First card") }, (root, project) =>
    Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      const claimed = yield* board.cardUpdate(
        { taskId: "task-one", actor: "Jake", claimedBy: "Jake" },
        [project],
      );
      expect(claimed.status).toBe("in_progress");
      expect(claimed.claimedBy).toBe("Jake");
      expect(NodeFS.readFileSync(NodePath.join(root, "tasks", "one.md"), "utf8")).toContain(
        "claimed_by",
      );

      const stolen = yield* Effect.result(
        board.cardUpdate({ taskId: "task-one", actor: "Mob", claimedBy: "Mob" }, [project]),
      );
      expect(stolen._tag).toBe("Failure");
      if (stolen._tag === "Failure")
        expect(stolen.failure).toMatchObject({ reason: "already_claimed" });

      const released = yield* board.cardUpdate(
        { taskId: "task-one", actor: "Jake", claimedBy: null },
        [project],
      );
      expect(released.claimedBy).toBeNull();
      expect(released.status).toBe("todo");
    }),
  ).pipe(Effect.provide(boardLayer(noGithub))),
);

it.effect("announces each move to done once, with the task title and actor", () =>
  withAios({ "one.md": cardFile("task-one", "First card") }, (_root, project) =>
    Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      const recent = () =>
        board.completions.pipe(
          Stream.runHead,
          Effect.map((value) => (value._tag === "Some" ? value.value : [])),
        );
      expect(yield* recent()).toEqual([]);

      yield* board.cardUpdate({ taskId: "task-one", actor: "Jake", status: "done" }, [project]);
      yield* board.cardUpdate({ taskId: "task-one", actor: "Jake", priority: "high" }, [project]);
      expect(yield* recent()).toEqual([
        expect.objectContaining({ taskId: "task-one", title: "First card", actor: "Jake" }),
      ]);

      yield* board.cardUpdate({ taskId: "task-one", actor: "Jake", status: "todo" }, [project]);
      yield* board.cardUpdate({ taskId: "task-one", actor: "Jake", status: "done" }, [project]);
      const twice = yield* recent();
      expect(twice).toHaveLength(2);
      expect(new Set(twice.map((completion) => completion.id)).size).toBe(2);
    }),
  ).pipe(Effect.provide(boardLayer(noGithub))),
);

it.effect("creates a card file linked to a project and reads it back", () =>
  withAios({}, (root, project) =>
    Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      const created = yield* board.cardCreate(
        {
          title: "Wire the dashboard",
          actor: "Jake",
          priority: "high",
          projectSlug: "leonidas-code",
        },
        [project],
      );
      expect(created).toMatchObject({
        title: "Wire the dashboard",
        status: "todo",
        priority: "high",
        projectSlug: "leonidas-code",
      });
      expect(NodeFS.existsSync(NodePath.join(root, "tasks", "wire-the-dashboard.md"))).toBe(true);
      const workspace = yield* board.workspace([project]);
      expect(workspace.tasks.map((task) => task.id)).toContain(created.id);
    }),
  ).pipe(Effect.provide(boardLayer(noGithub))),
);

it.effect("publishes open project cards to the shared board and marks them shared on disk", () => {
  const writes: Array<ReadonlyArray<string>> = [];
  return withAios(
    {
      "open.md": cardFile("task-open", "Open card"),
      "done.md": cardFile("task-done", "Done card").replace('"Not started"', '"Done"'),
    },
    (root, project) =>
      Effect.gen(function* () {
        const board = yield* TaskBoardService.TaskBoardService;
        yield* board.share(project, { projectId: project.id, shared: true, actor: "Jake" });
        const put = writes.find((args) => args.includes("PUT"));
        const content = put?.find((arg) => arg.startsWith("content="));
        const published = JSON.parse(
          Buffer.from(content!.slice("content=".length), "base64").toString("utf8"),
        );
        expect(published.tasks.map((task: { id: string }) => task.id)).toEqual(["task-open"]);
        expect(NodeFS.readFileSync(NodePath.join(root, "tasks", "open.md"), "utf8")).toMatch(
          /shared:\s*true/,
        );
        expect(NodeFS.readFileSync(NodePath.join(root, "tasks", "done.md"), "utf8")).not.toMatch(
          /shared:/,
        );
      }),
  ).pipe(
    Effect.provide(
      boardLayer(
        boardRunner(
          () => {},
          output("[]"),
          (args) => writes.push(args),
        ),
      ),
    ),
  );
});

it.effect(
  "files a clear capture as a task card, keeps a vague one as a note, and undoes both",
  () =>
    Effect.acquireUseRelease(
      Effect.sync(() => NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "leonidas-inbox-"))),
      (stateDir) =>
        Effect.gen(function* () {
          const board = yield* TaskBoardService.TaskBoardService;
          const root = NodePath.join(stateDir, "task-board");
          const tasks = () => NodeFS.readdirSync(NodePath.join(root, "tasks"));
          const drops = () => NodeFS.readdirSync(NodePath.join(root, "inbox"));

          const filed = yield* board.inboxDrop(
            { text: "call Mob about the hotkey", actor: "Jake" },
            [],
          );
          expect(filed).toMatchObject({ kind: "task", filedTask: "Call Mob about the hotkey" });
          expect(tasks()).toHaveLength(1);

          const vague = yield* board.inboxDrop(
            { text: "Should the hotkey be configurable?", actor: "Jake" },
            [],
          );
          expect(vague.kind).toBe("note");
          expect(vague.filedTask).toBeUndefined();
          expect(tasks()).toHaveLength(1);
          expect(drops()).toHaveLength(2);

          yield* board.inboxUndo({ id: filed.id }, []);
          expect(tasks()).toHaveLength(0);
          expect(drops()).toHaveLength(1);
        }).pipe(
          Effect.provide(
            boardLayer(noGithub).pipe(
              Layer.provide(Layer.succeed(ServerConfig, { stateDir } as ServerConfig["Service"])),
            ),
          ),
        ),
      (stateDir) => Effect.sync(() => NodeFS.rmSync(stateDir, { recursive: true, force: true })),
    ),
);

const findTask = (tasks: ReadonlyArray<TaskBoardTask>) =>
  tasks.find((task) => task.id === "task-one");

it.effect("refuses an edit made from an old view and keeps the newer edit and its history", () =>
  withAios({ "one.md": cardFile("task-one", "First card") }, (root, project) =>
    Effect.gen(function* () {
      const old = 1_767_225_600; // 2026-01-01, in seconds
      NodeFS.utimesSync(NodePath.join(root, "tasks", "one.md"), old, old);
      const board = yield* TaskBoardService.TaskBoardService;
      const seen = findTask((yield* board.workspace([project])).tasks)!;

      const first = yield* board.cardUpdate(
        {
          taskId: "task-one",
          actor: "Jake",
          title: "Jake title",
          expectedUpdatedAt: seen.updatedAt,
        },
        [project],
      );
      expect(first.title).toBe("Jake title");

      const stale = yield* Effect.result(
        board.cardUpdate(
          {
            taskId: "task-one",
            actor: "Mob",
            title: "Mob title",
            expectedUpdatedAt: seen.updatedAt,
          },
          [project],
        ),
      );
      expect(stale._tag).toBe("Failure");
      if (stale._tag === "Failure")
        expect(stale.failure).toMatchObject({ reason: "stale_revision" });
      const kept = findTask((yield* board.workspace([project])).tasks)!;
      expect(kept.title).toBe("Jake title");
      expect(kept.history.map((entry) => entry.actor)).toEqual(["Jake"]);

      const retried = yield* board.cardUpdate(
        { taskId: "task-one", actor: "Mob", priority: "low", expectedUpdatedAt: kept.updatedAt },
        [project],
      );
      expect(retried).toMatchObject({ title: "Jake title", priority: "low" });
      expect(retried.history.map((entry) => entry.actor)).toEqual(["Jake", "Mob"]);
    }),
  ).pipe(Effect.provide(boardLayer(noGithub))),
);

// The shared board copy of task-one, as a collaborator's machine would have published it.
const sharedCopy = (overrides: Partial<TaskBoardTask> = {}): TaskBoardTask => ({
  id: "task-one",
  project: "Leonidas",
  title: "First card",
  description: "",
  status: "todo",
  priority: "high",
  claimedBy: null,
  claimedAt: null,
  claimedAgent: null,
  completedBy: null,
  completedAt: null,
  completionSummary: null,
  createdAt: 0,
  updatedAt: 0,
  labels: [],
  source: "aios_card",
  projectSlug: "leonidas-code",
  shared: true,
  sharedBy: "Mob",
  sourceId: "task-one",
  sourceFile: "one.md",
  issueUrl: null,
  history: [],
  ...overrides,
});

// A stateful GitHub contents API: a PUT lands only with the current sha, like the real one.
const fakeGithub = (tasks: ReadonlyArray<TaskBoardTask>) => {
  const state = {
    tasks,
    sha: 1,
    puts: 0,
    failPuts: false,
    // Runs once before the next PUT, as if a collaborator wrote first.
    beforePut: null as null | (() => void),
  };
  const runner = ProcessRunner.ProcessRunner.of({
    run: (input) =>
      Effect.sync(() => {
        const path = input.args.find((arg) => arg.startsWith("repos/")) ?? "";
        const branch = /matching-refs\/heads\/(.+)$/.exec(path)?.[1];
        if (branch) return output(JSON.stringify([{ ref: `refs/heads/${branch}` }]));
        if (input.args.includes("PUT")) {
          state.puts++;
          if (state.failPuts) return output("", 1, "HTTP 502: Bad Gateway");
          const before = state.beforePut;
          state.beforePut = null;
          before?.();
          const body = JSON.parse(input.stdin ?? "{}") as { sha?: string; content?: string };
          const field = (name: "sha" | "content") => body[name];
          if (field("sha") !== String(state.sha)) {
            return output("", 1, "HTTP 409: sha does not match");
          }
          state.tasks = JSON.parse(Buffer.from(field("content")!, "base64").toString("utf8")).tasks;
          state.sha++;
          return output("{}");
        }
        if (path.includes("/contents/")) {
          const content = Buffer.from(JSON.stringify({ version: 1, tasks: state.tasks }));
          return output(
            JSON.stringify({ content: content.toString("base64"), sha: String(state.sha) }),
          );
        }
        return output("[]");
      }),
  });
  return { state, runner };
};

it.effect("refuses an edit to a shared-only task when the shared copy changed", () => {
  const github = fakeGithub([sharedCopy({ updatedAt: 5_000 })]);
  const edit = (expectedUpdatedAt: number) => ({
    taskId: "task-one",
    projectId: boardProject.id,
    actor: "Mob",
    priority: "low" as const,
    expectedUpdatedAt,
  });
  return Effect.gen(function* () {
    const board = yield* TaskBoardService.TaskBoardService;
    const stale = yield* Effect.result(board.cardUpdate(edit(4_000), [boardProject]));
    expect(stale._tag).toBe("Failure");
    if (stale._tag === "Failure") expect(stale.failure).toMatchObject({ reason: "stale_revision" });
    expect(github.state.puts).toBe(0);
    const updated = yield* board.cardUpdate(edit(5_000), [boardProject]);
    expect(updated.priority).toBe("low");
  }).pipe(Effect.provide(boardLayer(github.runner)));
});

const sharedCard = cardFile("task-one", "First card", 'shared: true\nshared_by: "Mob"\n');

it.effect("keeps a failed shared mirror visible until a retry publishes the edit", () => {
  const github = fakeGithub([sharedCopy()]);
  return withAios({ "one.md": sharedCard }, (root, project) =>
    Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      github.state.failPuts = true;
      const edited = yield* board.cardUpdate(
        { taskId: "task-one", actor: "Mob", title: "Renamed offline" },
        [project],
      );
      expect(edited).toMatchObject({ title: "Renamed offline", sharedSync: "failed" });
      expect(NodeFS.readFileSync(NodePath.join(root, "tasks", "one.md"), "utf8")).toMatch(
        /^shared_sync: failed$/m,
      );
      expect(findTask((yield* board.workspace([project])).tasks)?.sharedSync).toBe("failed");
      expect(github.state.tasks[0]?.title).toBe("First card");

      github.state.failPuts = false;
      yield* board.share(project, {
        projectId: project.id,
        taskIds: ["task-one"],
        shared: true,
        actor: "Mob",
      });
      const recovered = findTask((yield* board.workspace([project])).tasks);
      expect(recovered).toMatchObject({ shared: true });
      expect(recovered?.sharedSync).toBeUndefined();
      expect(github.state.tasks[0]).toMatchObject({ title: "Renamed offline" });
      expect(github.state.tasks[0]).not.toHaveProperty("sharedSync");
    }),
  ).pipe(Effect.provide(boardLayer(github.runner)));
});

it.effect("retries a mirror after a GitHub sha conflict and keeps the collaborator's edit", () => {
  const later = Date.now() + 60_000;
  const jakeNote = {
    id: "jake-note",
    taskId: "task-one",
    action: "progress" as const,
    actor: "Jake",
    timestamp: later,
    note: "Picked this up on my machine",
  };
  const github = fakeGithub([sharedCopy()]);
  return withAios({ "one.md": sharedCard }, (_root, project) =>
    Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      // Jake retitles the shared copy just before Mob's mirror lands, so Mob's first PUT is stale.
      github.state.beforePut = () => {
        github.state.tasks = [
          sharedCopy({ title: "Jake title", updatedAt: later, history: [jakeNote] }),
        ];
        github.state.sha++;
      };
      const edited = yield* board.cardUpdate(
        { taskId: "task-one", actor: "Mob", priority: "low" },
        [project],
      );
      expect(edited.sharedSync).toBeUndefined();
      expect(github.state.puts).toBe(2);
      const copy = github.state.tasks[0]!;
      expect(copy).toMatchObject({ title: "Jake title", priority: "low" });
      expect(copy.history.map((entry) => entry.actor).sort()).toEqual(["Jake", "Mob"]);
    }),
  ).pipe(Effect.provide(boardLayer(github.runner)));
});

it.effect("reads and updates one AIOS limit without changing other values", () =>
  withAios({}, (root, project) =>
    Effect.gen(function* () {
      const dir = NodePath.join(root, "standards");
      NodeFS.mkdirSync(dir, { recursive: true });
      const file = NodePath.join(dir, "limits.json");
      const before = JSON.stringify({
        batch_threshold_files: {
          label: "Batch",
          value: 3,
          default: 3,
          unit: "files",
          min: 1,
          max: 100,
        },
        overlay_modes: { label: "Overlays", value: 2, default: 2, unit: "modes", min: 0, max: 10 },
      });
      NodeFS.writeFileSync(file, before);
      const board = yield* TaskBoardService.TaskBoardService;
      expect((yield* board.aiosLimits([project])).map((item) => item.value)).toEqual([3, 2]);
      yield* board.aiosLimitSet([project], { id: "batch_threshold_files", value: 5 });
      const saved = NodeFS.readFileSync(file, "utf8");
      expect(JSON.parse(saved).batch_threshold_files.value).toBe(5);
      expect(JSON.parse(saved).overlay_modes.value).toBe(2);
      const failure = yield* Effect.result(
        board.aiosLimitSet([project], { id: "batch_threshold_files", value: 0 }),
      );
      expect(failure._tag).toBe("Failure");
      expect(NodeFS.readFileSync(file, "utf8")).toBe(saved);
    }),
  ).pipe(Effect.provide(boardLayer(noGithub))),
);

it.effect("ticks one brief priority in place and refuses a line that changed", () =>
  withAios({ "one.md": cardFile("task-one", "First card") }, (root, project) =>
    Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      const dir = NodePath.join(root, "logs", "briefings");
      NodeFS.mkdirSync(dir, { recursive: true });
      const file = "logs/briefings/2026-10-23-briefing.md";
      const before =
        "# Brief\r\n- **Priorities Seeded:**\r\n- [ ] **Ship:** today\r\n- [ ] **Call:** bank\r\n";
      NodeFS.writeFileSync(NodePath.join(root, file), before);

      const home = yield* board.home([project]);
      const ship = home.brief?.priorities.find((priority) => priority.title === "Ship");
      expect(ship?.line).toBe("- [ ] **Ship:** today");
      const ticked = yield* board.homePriorityToggle({ file, line: ship!.line!, done: true }, [
        project,
      ]);
      expect(ticked.line).toBe("- [x] **Ship:** today");
      expect(NodeFS.readFileSync(NodePath.join(root, file), "utf8")).toBe(
        before.replace("- [ ] **Ship:**", "- [x] **Ship:**"),
      );

      // The caller still holds the old line: the file changed, so nothing is written.
      const stale = yield* Effect.result(
        board.homePriorityToggle({ file, line: ship!.line!, done: true }, [project]),
      );
      expect(stale._tag).toBe("Failure");
      if (stale._tag === "Failure")
        expect(stale.failure).toMatchObject({ reason: "stale_revision" });

      const outside = yield* Effect.result(
        board.homePriorityToggle({ file: "tasks/one.md", line: "- [ ] **x:** y", done: true }, [
          project,
        ]),
      );
      expect(outside._tag).toBe("Failure");
      if (outside._tag === "Failure")
        expect(outside.failure).toMatchObject({ reason: "invalid_data" });
    }),
  ).pipe(Effect.provide(boardLayer(noGithub))),
);

it.effect(
  "sets a project's limit in project.md, keeps its other lines, and refuses bad values",
  () =>
    withAios(
      { "a.md": cardFile("task-a", "Alpha"), "b.md": cardFile("task-b", "Bravo") },
      (root, project) =>
        Effect.gen(function* () {
          const file = NodePath.join(root, "projects", "leonidas-code", "project.md");
          NodeFS.writeFileSync(file, "---\ntype: project\nname: Code\ncap: 2\n---\nNotes stay.\n");
          const board = yield* TaskBoardService.TaskBoardService;
          const set = (cap: number, warn: number, projectSlug = "leonidas-code") =>
            board.capSet([project], { projectSlug, cap, warn }).pipe(Effect.flip);

          yield* board.capSet([project], { projectSlug: "leonidas-code", cap: 3, warn: 2 });
          expect(NodeFS.readFileSync(file, "utf8")).toBe(
            "---\ntype: project\nname: Code\ncap: 3\nwarn: 2\n---\nNotes stay.\n",
          );
          yield* board.cardCreate(
            { title: "Charlie", actor: "Jake", projectSlug: "leonidas-code" },
            [project],
          );

          // A bad value or a name that is not a project writes nothing.
          const before = NodeFS.readFileSync(file, "utf8");
          expect(yield* set(0, 0)).toMatchObject({ reason: "invalid_data" });
          expect(yield* set(5, 9)).toMatchObject({ reason: "invalid_data" });
          expect(yield* set(5, 2, "inbox")).toMatchObject({ reason: "invalid_data" });
          expect(yield* set(5, 2, "../leonidas-code")).toMatchObject({ reason: "invalid_data" });
          // "." and ".." have no folder part, but they reach projects/ and the AIOS root.
          expect(yield* set(5, 2, "..")).toMatchObject({ reason: "invalid_data" });
          expect(yield* set(5, 2, ".")).toMatchObject({ reason: "invalid_data" });
          expect(NodeFS.existsSync(NodePath.join(root, "project.md"))).toBe(false);
          expect(NodeFS.existsSync(NodePath.join(root, "projects", "project.md"))).toBe(false);
          expect(NodeFS.readFileSync(file, "utf8")).toBe(before);
        }),
    ).pipe(Effect.provide(boardLayer(noGithub))),
);

it.effect("lets a default workspace create pass the project cap", () =>
  withAios(
    { "a.md": cardFile("task-a", "Alpha"), "b.md": cardFile("task-b", "Bravo") },
    (root, project) =>
      Effect.gen(function* () {
        NodeFS.writeFileSync(
          NodePath.join(root, "projects", "leonidas-code", "project.md"),
          ["---", "type: project", "cap: 2", "---", ""].join("\n"),
        );
        const board = yield* TaskBoardService.TaskBoardService;
        const created = yield* board.cardCreate(
          { title: "Charlie", actor: "Jake", projectSlug: "leonidas-code" },
          [project],
        );
        expect(created.sourceRoot).toBe(root);
        expect(NodeFS.existsSync(NodePath.join(root, "tasks", "charlie.md"))).toBe(true);
      }),
  ).pipe(Effect.provide(boardLayer(noGithub))),
);

it.effect("refuses a move into a full project and leaves the card where it was", () =>
  withAios(
    {
      "a.md": cardFile("task-a", "Alpha"),
      "c.md": cardFile("task-c", "Charlie").replace('"leonidas-code"', '"leonidas-scribe"'),
    },
    (root, project) =>
      Effect.gen(function* () {
        NodeFS.writeFileSync(
          NodePath.join(root, "projects", "leonidas-code", "project.md"),
          "---\ntype: project\ncap: 1\n---\n",
        );
        const before = NodeFS.readFileSync(NodePath.join(root, "tasks", "c.md"), "utf8");
        const board = yield* TaskBoardService.TaskBoardService;
        const error = yield* board
          .cardUpdate({ taskId: "task-c", actor: "Jake", projectSlug: "leonidas-code" }, [project])
          .pipe(Effect.flip);
        expect(error).toMatchObject({ reason: "project_full" });
        expect(error.message).toContain("Alpha");
        expect(NodeFS.readFileSync(NodePath.join(root, "tasks", "c.md"), "utf8")).toBe(before);
      }),
  ).pipe(Effect.provide(boardLayer(noGithub))),
);

it.effect("refuses to reopen a closed card into a full project", () =>
  withAios(
    {
      "a.md": cardFile("task-a", "Alpha"),
      "d.md": cardFile("task-d", "Delta").replace("Not started", "Done"),
    },
    (root, project) =>
      Effect.gen(function* () {
        NodeFS.writeFileSync(
          NodePath.join(root, "projects", "leonidas-code", "project.md"),
          "---\ntype: project\ncap: 1\n---\n",
        );
        const before = NodeFS.readFileSync(NodePath.join(root, "tasks", "d.md"), "utf8");
        const board = yield* TaskBoardService.TaskBoardService;
        const error = yield* board
          .cardUpdate({ taskId: "task-d", actor: "Jake", status: "todo" }, [project])
          .pipe(Effect.flip);
        expect(error).toMatchObject({ reason: "project_full" });
        expect(NodeFS.readFileSync(NodePath.join(root, "tasks", "d.md"), "utf8")).toBe(before);
      }),
  ).pipe(Effect.provide(boardLayer(noGithub))),
);

it.effect("reports each project's cap and warn line in the workspace snapshot", () =>
  withAios({ "a.md": cardFile("task-a", "Alpha") }, (root, project) =>
    Effect.gen(function* () {
      NodeFS.writeFileSync(
        NodePath.join(root, "projects", "leonidas-code", "project.md"),
        "---\ntype: project\ncap: 8\nwarn: 5\n---\n",
      );
      const board = yield* TaskBoardService.TaskBoardService;
      const entry = (yield* board.workspace([project])).projects.find(
        (item) => item.slug === "leonidas-code",
      );
      expect(entry).toMatchObject({ cap: 8, warn: 5, open: 1 });
    }),
  ).pipe(Effect.provide(boardLayer(noGithub))),
);

it.effect("counts only cards in the AIOS folder toward a project's cap", () =>
  withAios({ "a.md": cardFile("task-a", "Alpha") }, (root, project) => {
    const stateDir = NodePath.join(root, "native-state");
    // A card made before cards moved to the AIOS still lives in the native board.
    const nativeTasks = NodePath.join(stateDir, "task-board", "tasks");
    NodeFS.mkdirSync(nativeTasks, { recursive: true });
    NodeFS.writeFileSync(
      NodePath.join(nativeTasks, "native-card.md"),
      cardFile("task-native-card", "Native card"),
    );
    return Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      const entry = (yield* board.workspace([project])).projects.find(
        (item) => item.slug === "leonidas-code",
      );
      // Both cards show on the board, but the cap refuses against the folder's one card.
      expect(entry).toMatchObject({ open: 2, capOpen: 1 });
    }).pipe(
      Effect.provide(
        boardLayer(noGithub).pipe(
          Layer.provide(Layer.succeed(ServerConfig, { stateDir } as ServerConfig["Service"])),
        ),
      ),
    );
  }),
);

it.effect("applies a change set with a ledger and undoes it byte for byte", () =>
  withAios(
    { "a.md": cardFile("task-a", "Alpha"), "b.md": cardFile("task-b", "Bravo") },
    (root, project) =>
      Effect.gen(function* () {
        const read = (name: string) =>
          NodeFS.readFileSync(NodePath.join(root, "tasks", name), "utf8");
        const start = [read("a.md"), read("b.md")];
        const board = yield* TaskBoardService.TaskBoardService;
        const request = {
          actor: "Jake",
          changes: [
            { taskId: "task-a", status: "done" as const },
            { taskId: "task-b", priority: "low" as const },
          ],
        };
        const dry = yield* board.applyChangeSet({ ...request, mode: "dryRun" }, [project]);
        expect(dry.rows.map((row) => row.outcome)).toEqual(["changed", "changed"]);
        expect([read("a.md"), read("b.md")]).toEqual(start);

        const applied = yield* board.applyChangeSet({ ...request, mode: "apply" }, [project]);
        expect(applied.ledgerId).not.toBeNull();
        expect(
          NodeFS.existsSync(
            NodePath.join(root, "audits", "task-changes", `${applied.ledgerId}.csv`),
          ),
        ).toBe(true);
        expect(read("a.md")).toContain("Done");

        const undone = yield* board.applyChangeSet(
          { actor: "Jake", mode: "undo", ledgerId: applied.ledgerId! },
          [project],
        );
        expect(undone.rows.map((row) => row.outcome)).toEqual(["restored", "restored"]);
        expect([read("a.md"), read("b.md")]).toEqual(start);
      }),
  ).pipe(Effect.provide(boardLayer(noGithub))),
);

it.effect("undo leaves a card alone when it changed after the change set", () =>
  withAios({ "a.md": cardFile("task-a", "Alpha") }, (root, project) =>
    Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      const applied = yield* board.applyChangeSet(
        { actor: "Jake", mode: "apply", changes: [{ taskId: "task-a", priority: "low" }] },
        [project],
      );
      const file = NodePath.join(root, "tasks", "a.md");
      NodeFS.appendFileSync(file, "\nEdited later.\n");
      const edited = NodeFS.readFileSync(file, "utf8");
      const undone = yield* board.applyChangeSet(
        { actor: "Jake", mode: "undo", ledgerId: applied.ledgerId! },
        [project],
      );
      expect(undone.rows.map((row) => row.outcome)).toEqual(["conflict"]);
      expect(NodeFS.readFileSync(file, "utf8")).toBe(edited);
    }),
  ).pipe(Effect.provide(boardLayer(noGithub))),
);

it("gives a project in a shared folder its own task label", () => {
  const folder = { workspaceRoot: "D:\\work\\projects\\aios", title: "My Finances" };
  expect(TaskBoardService.aiosSlugFor(folder)).toBe("aios");
  expect(TaskBoardService.aiosSlugFor({ ...folder, sharesFolder: true })).toBe("my-finances");
});

// A fake `gh`: it records every `issue` and `label` call and never reaches GitHub.
const ghRunner = (calls: Array<ReadonlyArray<string>>, loggedIn = true) =>
  ProcessRunner.ProcessRunner.of({
    run: (input) =>
      Effect.sync(() => {
        calls.push(input.args);
        if (!loggedIn) return output("", 4, "To get started with GitHub CLI, run: gh auth login");
        return output(
          input.args[1] === "create" ? "https://github.com/ItzJsimp/leonidas-code/issues/41\n" : "",
        );
      }),
  });

const moveCards = (
  cards: Readonly<Record<string, string>>,
  moves: ReadonlyArray<readonly [string, "in_progress" | "done" | "retired" | "todo"]>,
  loggedIn = true,
) => {
  const calls: Array<ReadonlyArray<string>> = [];
  return withAios(cards, (root, project) =>
    Effect.gen(function* () {
      NodeFS.writeFileSync(
        NodePath.join(root, "projects", "leonidas-code", "project.md"),
        "---\nrepo: ItzJsimp/leonidas-code\n---\n",
      );
      const board = yield* TaskBoardService.TaskBoardService;
      const results: TaskBoardTask[] = [];
      for (const [taskId, status] of moves) {
        results.push(yield* board.cardUpdate({ taskId, actor: "Jake", status }, [project]));
      }
      const files = Object.keys(cards).map((name) =>
        NodeFS.readFileSync(NodePath.join(root, "tasks", name), "utf8"),
      );
      return { calls, results, files };
    }),
  ).pipe(Effect.provide(boardLayer(ghRunner(calls, loggedIn))));
};

const issueCard = (id: string, extra: string, body = "Secret plan text.") =>
  `${cardFile(id, `Card ${id}`, extra)}\n${body}\n\n## Done when\n- [ ] the gate for ${id}\n`;

it.effect("closes a card's issue when it moves to Done, and reopens it", () =>
  Effect.gen(function* () {
    const { calls } = yield* moveCards({ "one.md": issueCard("one", "issue: 12\n") }, [
      ["one", "in_progress"],
      ["one", "done"],
      ["one", "todo"],
    ]);
    const repo = ["--repo", "ItzJsimp/leonidas-code"];
    expect(calls).toEqual([
      ["issue", "close", "12", ...repo],
      ["issue", "reopen", "12", ...repo],
    ]);
  }),
);

it.effect("closes a retired card's issue with a label", () =>
  Effect.gen(function* () {
    const { calls } = yield* moveCards({ "one.md": issueCard("one", "issue: 12\n") }, [
      ["one", "retired"],
    ]);
    expect(calls.map((args) => args.slice(0, 2).join(" "))).toEqual([
      "label create",
      "issue edit",
      "issue close",
    ]);
  }),
);

it.effect("creates an issue from the title and Done when lines only", () =>
  Effect.gen(function* () {
    const { calls, results, files } = yield* moveCards(
      {
        "one.md": issueCard("one", "issue: new\n"),
        "two.md": issueCard("two", "issue: new\n"),
      },
      [
        ["one", "in_progress"],
        ["two", "in_progress"],
        ["one", "in_progress"],
      ],
    );
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual([
      "issue",
      "create",
      "--repo",
      "ItzJsimp/leonidas-code",
      "--title",
      "Card one",
      "--body",
      "## Done when\n- [ ] the gate for one",
    ]);
    expect(JSON.stringify(calls)).not.toContain("Secret plan text");
    expect(files[0]).toContain("issue: https://github.com/ItzJsimp/leonidas-code/issues/41");
    expect(results).toHaveLength(3);
  }),
);

it.effect("never calls gh for a private or sensitive card", () =>
  Effect.gen(function* () {
    const { calls } = yield* moveCards(
      {
        "tag.md": issueCard("tag", 'issue: new\ntags: ["private"]\n'),
        "flag.md": issueCard("flag", "issue: new\nprivate: true\n"),
        "biz.md": issueCard("biz", "issue: new\n", "A SimplyGersi deal."),
        "money.md": issueCard("money", "issue: new\n", "See domains/finances/summary.md"),
        "person.md": issueCard("person", "issue: new\n", "See contacts/josh.md"),
        "plain.md": issueCard("plain", ""),
      },
      ["tag", "flag", "biz", "money", "person", "plain"].map((id) => [id, "done"] as const),
    );
    expect(calls).toEqual([]);
  }),
);

it.effect("keeps a card file-only, with no error, when gh has no login", () =>
  Effect.gen(function* () {
    const { calls, results, files } = yield* moveCards(
      { "one.md": issueCard("one", "issue: new\n") },
      [["one", "done"]],
      false,
    );
    expect(calls).toHaveLength(1);
    expect(results[0]?.status).toBe("done");
    expect(files[0]).toContain("issue: new");
  }),
);

const withState = <A, E>(
  use: (stateDir: string) => Effect.Effect<A, E, TaskBoardService.TaskBoardService>,
) =>
  Effect.acquireUseRelease(
    Effect.sync(() => NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "native-props-"))),
    (stateDir) =>
      use(stateDir).pipe(
        Effect.provide(
          boardLayer(noGithub).pipe(
            Layer.provide(Layer.succeed(ServerConfig, { stateDir } as ServerConfig["Service"])),
          ),
        ),
      ),
    (stateDir) => Effect.sync(() => NodeFS.rmSync(stateDir, { recursive: true, force: true })),
  );

it.effect("a user with no AIOS adds, sets, retypes and deletes a custom property", () =>
  withState((stateDir) =>
    Effect.gen(function* () {
      const board = yield* TaskBoardService.TaskBoardService;
      const base = { projectSlug: "home", actor: "Ann" };
      const card = yield* board.cardCreate({ title: "Paint", ...base }, []);
      const [size] = yield* board.propertySet([], {
        ...base,
        key: null,
        property: { label: "Size", type: "multi_select", options: ["Big", "Small"] },
      });
      expect(size?.key).toBe("x_size");
      expect(yield* board.propertiesList([])).toEqual({ home: [size] });

      const edit = { taskId: card.id, actor: "Ann" };
      const updated = yield* board.cardUpdate({ ...edit, props: { x_size: ["Big", "Small"] } }, []);
      expect(updated.props).toEqual({ x_size: ["Big", "Small"] });
      const refused = yield* Effect.exit(
        board.cardUpdate({ ...edit, props: { x_size: ["Huge"] } }, []),
      );
      expect(reasonOf(refused)).toContain("does not fit Size");

      const retyped = yield* Effect.exit(
        board.propertySet([], {
          ...base,
          key: "x_size",
          property: { label: "Size", type: "number" },
        }),
      );
      expect(reasonOf(retyped)).toContain("1 task has a value");

      expect(yield* board.propertySet([], { ...base, key: "x_size", property: null })).toEqual([]);
      const [after] = (yield* board.workspace([])).tasks;
      expect(after?.props).toBeUndefined();
      const dir = NodePath.join(stateDir, "task-board", "tasks");
      const text = NodeFS.readFileSync(NodePath.join(dir, NodeFS.readdirSync(dir)[0]!), "utf8");
      expect(text).not.toMatch(/^x_size/m);
    }),
  ),
);

it.effect("keeps each project's properties apart and guards a private task", () =>
  withAios(
    {
      "a.md": cardFile("task-a", "A"),
      "b.md": cardFile("task-b", "B", "private: true\narea: legal\n"),
    },
    (_root, project) =>
      Effect.gen(function* () {
        const board = yield* TaskBoardService.TaskBoardService;
        yield* board.propertySet([project], {
          projectSlug: "leonidas-code",
          actor: "Jake",
          key: null,
          property: { label: "Cost", type: "number" },
        });
        const set = (taskId: string, extra: object = {}) =>
          board.cardUpdate({ taskId, actor: "Jake", props: { x_cost: "4" }, ...extra }, [project]);
        expect((yield* set("task-a")).props).toEqual({ x_cost: "4" });
        expect(reasonOf(yield* Effect.exit(set("task-b")))).toContain("public");
        expect(reasonOf(yield* Effect.exit(set("task-a", { projectSlug: "other" })))).toContain(
          "no property",
        );
      }).pipe(Effect.provide(boardLayer(noGithub))),
  ),
);
