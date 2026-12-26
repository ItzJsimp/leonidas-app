import { describe, expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { DetachedTabContext } from "~/components/twoState/detachedTab";
import { useUrlChoice, useUrlChoices, useUrlText } from "./useUrlState";

function View() {
  const [range, setRange] = useUrlChoice("range", ["day", "week"], "day");
  const [kinds, setKinds] = useUrlChoices("kinds", ["a", "b", "c"]);
  const [project, setProject] = useUrlText("project");
  return (
    <>
      <output>{`${range}/${kinds.join("+")}/${project ?? "none"}`}</output>
      <button
        type="button"
        onClick={() => {
          setRange("week");
          setKinds(["b", "c"]);
          setProject("42");
        }}
      >
        Set all
      </button>
      <button
        type="button"
        onClick={() => {
          setRange("day");
          setKinds([]);
          setProject(undefined);
        }}
      >
        Clear all
      </button>
    </>
  );
}

describe("useUrlState", () => {
  it("reads the view back from the URL after a refresh", async () => {
    await using screen = await render(<View />, {
      router: "/?range=week&kinds=a,c&project=Alpha",
    });
    await expect.element(screen.getByRole("status")).toHaveTextContent("week/a+c/Alpha");
  });

  it("ignores values it does not know", async () => {
    await using screen = await render(<View />, { router: "/?range=year&kinds=z,b&project=5" });
    await expect.element(screen.getByRole("status")).toHaveTextContent("day/b/none");
  });

  it("applies several changes made in one click and keeps other values", async () => {
    await using screen = await render(<View />, { router: "/?tab=inbox" });
    await screen.getByRole("button", { name: "Set all" }).click();
    await expect.element(screen.getByRole("status")).toHaveTextContent("week/b+c/42");
    expect(screen.router?.latestLocation.search).toEqual({
      tab: "inbox",
      range: "week",
      kinds: "b,c",
      project: "42",
    });

    await screen.getByRole("button", { name: "Clear all" }).click();
    await expect.element(screen.getByRole("status")).toHaveTextContent("day//none");
    expect(screen.router?.latestLocation.searchStr).toBe("?tab=inbox");
  });

  it("leaves the chat URL alone in the left pane of the split", async () => {
    await using screen = await render(
      <DetachedTabContext value={{ tab: null, setTab: () => {} }}>
        <View />
      </DetachedTabContext>,
      { router: "/?range=week" },
    );
    await expect.element(screen.getByRole("status")).toHaveTextContent("day//none");
    await screen.getByRole("button", { name: "Set all" }).click();
    await expect.element(screen.getByRole("status")).toHaveTextContent("week/b+c/42");
    expect(screen.router?.latestLocation.searchStr).toBe("?range=week");
  });
});
