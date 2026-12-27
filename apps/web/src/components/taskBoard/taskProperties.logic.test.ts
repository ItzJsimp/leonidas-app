import { describe, expect, it } from "vite-plus/test";

import type { TaskProperty } from "@t3tools/contracts";

import type { TaskView } from "./taskBoard.logic";
import {
  customColumns,
  propertiesOf,
  propertyText,
  shownProperties,
  typedProblem,
  webLink,
} from "./taskProperties.logic";

const task = (section: string, props?: TaskView["props"]) => ({ section, props }) as TaskView;
const byProject = {
  app: [{ key: "x_size", label: "Size", type: "select" as const, options: ["Big"] }],
  site: [
    { key: "x_size", label: "Size", type: "number" as const },
    { key: "x_client", label: "Client", type: "person" as const },
  ],
};

describe("customColumns", () => {
  it("shows the union once, and only the projects in scope", () => {
    const ids = (scope: string[] | null, tasks: TaskView[] = []) =>
      customColumns(byProject, tasks, scope).map((column) => column.id);
    expect(ids(null)).toEqual(["x_size", "x_client"]);
    expect(ids(["app"])).toEqual(["x_size"]);
    expect(ids(["app"], [task("site", { x_other: "1" })])).toEqual(["x_size"]);
  });

  it("gives a teammate's value with no definition a readable column", () => {
    expect(customColumns({}, [task("app", { x_due_soon: "yes" })], null)).toEqual([
      { id: "x_due_soon", label: "Due soon" },
    ]);
  });
});

describe("shownProperties", () => {
  it("uses the task's own project and marks a value with no definition", () => {
    const shown = shownProperties(byProject, task("App", { x_size: "Big", x_loose: "a" }));
    expect(shown.map((item) => [item.property.type, item.defined])).toEqual([
      ["select", true],
      ["text", false],
    ]);
    expect(propertiesOf(byProject, "none")).toEqual([]);
  });
});

describe("typed values", () => {
  it("accepts what the server accepts", () => {
    expect(typedProblem("number", "-3.5")).toBeNull();
    expect(typedProblem("number", "3kg")).not.toBeNull();
    expect(typedProblem("url", "https://a.b/c")).toBeNull();
    expect(typedProblem("url", "a.b")).not.toBeNull();
    expect(typedProblem("url", "")).toBeNull();
  });

  it("never opens a link that is not a web link", () => {
    expect(webLink("javascript:alert(1)")).toBeNull();
    expect(webLink("https://a.b")).toBe("https://a.b");
  });
});

describe("propertyText", () => {
  const text = (type: TaskProperty["type"], value: string | string[] | undefined) =>
    propertyText({ key: "x_p", label: "Effort", type } as TaskProperty, value, [
      { name: "Ann Lee", slug: "ann" } as never,
    ]);

  it("names the property and its value, and hides an empty one", () => {
    expect(text("select", "M")).toBe("Effort M");
    expect(text("multi_select", ["A", "B"])).toBe("Effort A, B");
    expect(text("person", "ann")).toBe("Effort Ann Lee");
    expect(text("url", "https://www.example.com/a")).toBe("example.com/a");
    expect(text("text", undefined)).toBeNull();
  });

  it("shows a checkbox by its name only when it is ticked", () => {
    expect(text("checkbox", "true")).toBe("Effort");
    expect(text("checkbox", "false")).toBeNull();
  });
});
