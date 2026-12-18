// @vitest-environment jsdom
import type { ServerProviderSkill } from "@t3tools/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { ComposerSkillsPanel } from "./ComposerSkillsPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const skill = (name: string, extra: Partial<ServerProviderSkill> = {}): ServerProviderSkill => ({
  name,
  path: `/skills/${name}/SKILL.md`,
  scope: "system",
  enabled: true,
  description: `About ${name}`,
  ...extra,
});

const SKILLS = [
  skill("implement", { job: "build" }),
  skill("grilling", { job: "plan" }),
  skill("to-spec", { job: "plan" }),
  skill("my-own"),
];

let host: HTMLDivElement;
let root: Root;
const onSelect = vi.fn();

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  onSelect.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<ComposerSkillsPanel skills={SKILLS} onSelect={onSelect} />));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const key = (init: KeyboardEventInit) =>
  act(() => {
    host
      .querySelector("input")
      ?.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
  });
const names = () =>
  [...host.querySelectorAll('[role="option"]')].map((row) => row.textContent?.split("About")[0]);

it("moves with the arrow keys and starts the highlighted skill on Enter", () => {
  key({ key: "ArrowDown" });
  key({ key: "Enter" });
  expect(onSelect).toHaveBeenCalledWith("grilling");
});

it("stars the highlighted skill with Alt S and leads with it next time", () => {
  key({ key: "s", code: "KeyS", altKey: true });
  expect(JSON.parse(localStorage.getItem("leonidas:skill-menu-starred") ?? "[]")).toEqual([
    "implement",
  ]);
  expect(host.textContent).toContain("Starred");
  expect(names()[0]).toBe("implement");
});

it("remembers a started skill as recent", () => {
  key({ key: "ArrowDown" });
  key({ key: "Enter" });
  expect(JSON.parse(localStorage.getItem("leonidas:skill-menu-recent") ?? "[]")).toEqual([
    "grilling",
  ]);
});

it("turns into one ranked list while typing and hides the view switch", () => {
  const input = host.querySelector("input");
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, "spec");
    input?.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(host.textContent).toContain("1 match");
  expect(host.textContent).not.toContain("By job");
  expect(names()).toEqual(["to-spec"]);
});
