import "../../index.css";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { onOpenCommandPalette, type CommandPaletteOpenDetail } from "../../commandPaletteBus";
import { Dialog, DialogPopup } from "../ui/dialog";
import { NewProjectWindow } from "./NewProjectWindow";

const data = vi.hoisted(() => ({
  root: null as string | null,
  newProjectsRoot: undefined as string | undefined,
  make: vi.fn(),
  newProject: vi.fn(),
}));
vi.mock("./useAiosProjectRoot", () => ({
  useAiosProjectRoot: () => ({ environmentId: "env", workspaces: [], root: data.root }),
}));
vi.mock("./useMakeAiosProject", () => ({
  useMakeAiosProject: () => ({ madeRoot: null, make: data.make }),
}));
vi.mock("~/hooks/useNewProject", () => ({ useNewProject: () => data.newProject }));
vi.mock(import("~/state/environments"), async (original) => ({
  ...(await original()),
  usePrimaryEnvironmentId: (() => "env") as never,
  useEnvironments: (() => ({
    environments: [
      {
        environmentId: "env",
        connection: { phase: "connected" },
        serverConfig: { newProjectsRoot: data.newProjectsRoot },
      },
    ],
  })) as never,
}));

const GOAL = "An online shop for my handmade candles. I want to open it in March.";
async function open(place: { root?: string; newProjectsRoot?: string }, width = 1440) {
  data.root = place.root ?? null;
  data.newProjectsRoot = place.newProjectsRoot;
  data.make.mockReset().mockResolvedValue(null);
  data.newProject.mockReset().mockResolvedValue(true);
  await page.viewport(width, 844);
  const onDone = vi.fn();
  const screen = await render(
    <Dialog open>
      <DialogPopup>
        <NewProjectWindow onDone={onDone} />
      </DialogPopup>
    </Dialog>,
  );
  await userEvent.fill(page.getByRole("textbox", { name: "What do you want to make?" }), GOAL);
  return { onDone, [Symbol.asyncDispose]: () => screen[Symbol.asyncDispose]() };
}
const name = () => page.getByRole("textbox", { name: "Name" });
const create = () => page.getByRole("button", { name: "Create project" });

describe("NewProjectWindow", () => {
  it("names the project from the text until the user types a name", async () => {
    await using _screen = await open({ root: "C:\\AIOS" });
    await expect.element(name()).toHaveValue("Online shop");
    await expect
      .element(page.getByRole("button", { name: "Saved in C:\\AIOS\\projects\\online-shop" }))
      .toBeVisible();
    await userEvent.fill(name(), "Candle shop");
    await userEvent.fill(
      page.getByRole("textbox", { name: "What do you want to make?" }),
      "A blog",
    );
    await expect.element(name()).toHaveValue("Candle shop");
    await page.screenshot({ path: "../../../.vitest/new-project/window.png", scale: "device" });
  });

  it("makes the project from the template in an AIOS, with the text in its first message", async () => {
    await using screen = await open({ root: "C:\\AIOS" });
    await create().click();
    await expect.poll(() => screen.onDone).toHaveBeenCalled();
    expect(data.make).toHaveBeenCalledWith(
      expect.objectContaining({ environmentId: "env", title: "Online shop", purpose: GOAL }),
    );
    expect(data.make.mock.calls[0]![0].firstMessage.startsWith(GOAL)).toBe(true);
  });

  it("stays open and says what went wrong", async () => {
    await using screen = await open({ root: "C:\\AIOS" });
    data.make.mockResolvedValue("Could not make the project folder.");
    await create().click();
    await expect.element(page.getByText("Could not make the project folder.")).toBeVisible();
    expect(screen.onDone).not.toHaveBeenCalled();
    await expect.element(create()).toBeEnabled();
  });

  it("makes a plain folder for a user with no AIOS", async () => {
    await using screen = await open({ newProjectsRoot: "/home/alex/projects" });
    await create().click();
    await expect.poll(() => screen.onDone).toHaveBeenCalled();
    expect(data.newProject).toHaveBeenCalledWith({
      environmentId: "env",
      name: "Online shop",
      publishTo: null,
      firstMessage: GOAL,
    });
    expect(data.make).not.toHaveBeenCalled();
  });

  it("takes the text along to a folder or a Git link", async () => {
    await using screen = await open({});
    // There is no place for a new folder, so only these two ways show.
    await expect.element(create()).not.toBeInTheDocument();
    const asked: CommandPaletteOpenDetail[] = [];
    const stop = onOpenCommandPalette((detail) => asked.push(detail));
    await page.getByRole("button", { name: "Open a folder" }).click();
    await page.getByRole("button", { name: "Use a Git link" }).click();
    stop();
    expect(screen.onDone).toHaveBeenCalledTimes(2);
    expect(asked).toEqual([
      { open: "add-project", source: "folder", firstMessage: GOAL },
      { open: "add-project", source: "git-link", firstMessage: GOAL },
    ]);
  });

  it("fits a phone", async () => {
    await using _screen = await open({ root: "C:\\AIOS" }, 390);
    await expect.element(create()).toBeInViewport();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    await page.screenshot({ path: "../../../.vitest/new-project/phone.png", scale: "device" });
  });
});
