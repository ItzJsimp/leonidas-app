import { expect, it } from "vite-plus/test";

import {
  HANDOFF_COMMAND_MESSAGE_PREFIX,
  handoffCommandText,
  handoffProviderText,
} from "./handoffCommand.ts";

const id = `${HANDOFF_COMMAND_MESSAGE_PREFIX}1`;

it("shows only the command and gives the provider the rules", () => {
  expect(handoffCommandText(["session-handoff"])).toBe("$session-handoff");
  expect(handoffProviderText(id, "$session-handoff")).toMatch(/^\$session-handoff .*```text/s);
  expect(handoffCommandText([])).toBe("/handoff");
  const plain = handoffProviderText(id, "/handoff");
  expect(plain).not.toMatch(/^\//);
  expect(plain).toContain("handoff-docs/");
});

it("leaves a typed message alone", () => {
  expect(handoffProviderText("message-1", "/handoff")).toBe("/handoff");
});
