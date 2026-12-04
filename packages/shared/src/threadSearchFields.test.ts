import { expect, it } from "vite-plus/test";

import { threadSearchFields } from "./threadSearchFields.ts";

it("lists title, project, branch and id and skips empty fields", () => {
  const thread = { title: "Fix login", id: "thread-1", branch: "feature/auth" };
  expect(threadSearchFields(thread, "Alpha")).toEqual([
    "Fix login",
    "Alpha",
    "feature/auth",
    "thread-1",
  ]);
  expect(threadSearchFields({ ...thread, branch: null }, undefined)).toEqual([
    "Fix login",
    "thread-1",
  ]);
});
