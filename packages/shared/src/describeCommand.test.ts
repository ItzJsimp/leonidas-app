import { describe, expect, it } from "vite-plus/test";

import { backgroundCommandText, describeCommand } from "./describeCommand.ts";

describe("describeCommand", () => {
  it.each([
    [
      `cd "D:/My AIOS" && python -u scripts/triage-memory-queue.py 2>&1 | grep --line-buffered -E '^(judged|open|Traceback)' | cut -c1-160`,
      "Run the triage memory queue script",
    ],
    [
      "pwsh -NoProfile -File scripts/Start-AgentTask.ps1 -Task a",
      "Run the start agent task script",
    ],
    ["bash -lc 'vp test run src/a.test.ts'", "Run tests"],
    [
      `pwsh -NoProfile -Command "rtk proxy .\\node_modules\\.bin\\vp.cmd test run a.test.ts"`,
      "Run tests",
    ],
    ["pnpm install --frozen-lockfile && pnpm run build", "Install packages, then build the app"],
    ["pnpm vp test run", "Run tests"],
    ["npm run typecheck", "Check the code for type errors"],
    ["NODE_ENV=test timeout 60 npx vitest run", "Run tests"],
    ["python -m http.server 8765", "Run a web server on this computer"],
    ["python -m pytest -q", "Run tests"],
    ["python - <<'E'\nimport os; rm = 1\nprint(os)\nE", "Run a short script"],
    ["git -C repo push -u origin main", "Upload code changes"],
    ["gh run watch 123", "Wait for the online tests"],
    ["until curl -s localhost:3000; do sleep 2; done", "Wait until something is ready"],
    ["sleep 30 && gh pr checks 12", "Check the pull request tests"],
    ["sleep 180", "Wait"],
    ["curl -sL https://api.example.com/v1/items?x=1", "Get data from api.example.com"],
    ["curl http://localhost:3000/health", "Check an app on this computer"],
    ['rg -n "TODO: fix" src', 'Search for "TODO: fix"'],
    ["cat apps/web/src/index.css | head -5", "Read index.css"],
    ["rm -rf build", "Delete files"],
    ["docker compose up -d", "Start a container"],
    ["C:\\tools\\gcloud.exe run deploy", "Run gcloud"],
    ["cd src", "Run a command"],
    ["", "Run a command"],
  ])("%s", (command, label) => {
    expect(describeCommand(command)).toBe(label);
  });

  it("counts the rest when a command has more than two steps", () => {
    expect(describeCommand("git fetch && pnpm install && pnpm build")).toBe(
      "Get the latest code, then 2 more steps",
    );
  });

  it("stays short and quick for a very long command", () => {
    const label = describeCommand(`rg "${"x".repeat(50_000)}" src`);
    expect(label.length).toBeLessThan(80);
  });
});

describe("backgroundCommandText", () => {
  it("tells the agent's words from shell text", () => {
    const command = "git push origin main";
    expect(backgroundCommandText({ description: "Push the fix", command })).toEqual({
      label: "Push the fix",
      command,
    });
    // Claude repeats the command, cut to a limit, when the agent wrote no description.
    expect(backgroundCommandText({ description: "git push orig…", command })).toEqual({
      label: "Upload code changes",
      command,
    });
    // An older server sends no command.
    expect(backgroundCommandText({ description: command })).toEqual({
      label: "Upload code changes",
      command,
    });
    expect(backgroundCommandText({ description: "Push the fix" })).toEqual({
      label: "Push the fix",
      command: null,
    });
    expect(backgroundCommandText({})).toEqual({ label: "Run a command", command: null });
  });
});
