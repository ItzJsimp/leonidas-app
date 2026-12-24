import { assert, describe, it } from "@effect/vitest";

import {
  codexCommandApprovalPrompt,
  codexPermissionsApprovalPrompt,
} from "./codexApprovalPrompt.ts";

describe("Codex approval prompts", () => {
  it("shows the command itself, then Codex's reason", () => {
    assert.equal(
      codexCommandApprovalPrompt({ command: "rm -rf dist", reason: " Clean the build " }),
      "rm -rf dist\n\nReason: Clean the build",
    );
    assert.equal(codexCommandApprovalPrompt({ command: "ls", reason: null }), "ls");
    assert.equal(codexCommandApprovalPrompt({ reason: "Needs the network" }), "Needs the network");
    assert.isUndefined(codexCommandApprovalPrompt({}));
  });

  it("names the host a network request connects to", () => {
    assert.equal(
      codexCommandApprovalPrompt({
        command: "npm ci",
        networkApprovalContext: { host: "registry.example.com", protocol: "https" },
      }),
      "npm ci\nconnect to https://registry.example.com",
    );
  });

  it("lists each permission", () => {
    assert.equal(
      codexPermissionsApprovalPrompt({
        permissions: {
          fileSystem: { write: ["/work/out"], read: ["/work/in"] },
          network: { enabled: true },
        },
        reason: "Build the report",
      }),
      "write /work/out\nread /work/in\nuse the network\n\nReason: Build the report",
    );
  });
});
