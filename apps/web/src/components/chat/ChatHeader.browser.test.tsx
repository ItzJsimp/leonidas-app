import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { ChatHeader } from "./ChatHeader";
import { ThreadGoalControls } from "./ThreadGoalControls";
import "../../index.css";

const environmentId = EnvironmentId.make("environment-1");
const threadId = ThreadId.make("thread-1");
const noop = () => {};

// ChatView keys both controls by thread, so a thread switch resets each one.
function header(goalRequest: Parameters<typeof ThreadGoalControls>[0]["request"] = null) {
  const threadKey = `${environmentId}:${threadId}`;
  return (
    <ChatHeader
      activeThreadEnvironmentId={environmentId}
      activeThreadId={threadId}
      activeThreadTitle="Plan the launch"
      isServerThread
      activeProject={null}
      parentThreadLink={null}
      onOpenThread={noop}
      rightPanelOpen={false}
      onNewThreadInProject={noop}
      goalControls={
        <ThreadGoalControls
          key={threadKey}
          goal={null}
          disabled={false}
          request={goalRequest}
          onControl={async () => true}
        />
      }
      keepWarmControls={<span key={threadKey}>Keep warm</span>}
    />
  );
}

it("keeps one goal dialog, with its text, while the header updates", async () => {
  const request = { action: "start", condition: "", nonce: 1 } as const;
  await using screen = await render(header());
  await screen.rerender(header(request));
  const condition = page.getByLabelText("Completion condition");
  await condition.fill("All tests pass");

  await screen.rerender(header(request));
  await screen.rerender(header(request));

  await expect.element(condition).toHaveValue("All tests pass");
  // A role query skips the dialogs that a newer one covers, so count them in the DOM.
  expect(document.querySelectorAll('[role="alertdialog"]')).toHaveLength(1);

  await page.getByRole("button", { name: "Cancel" }).click();
  await expect.element(page.getByRole("alertdialog")).not.toBeInTheDocument();
});

it("keeps the Handoff button clear of the title and the window buttons at every width", async () => {
  await page.viewport(1700, 800);
  const nativeInset = 138;
  const layouts = [
    { name: "side panel open", rightPanelOpen: true, nativeControlsInset: false, reserved: 0 },
    { name: "browser", rightPanelOpen: false, nativeControlsInset: false, reserved: 224 },
    {
      name: "desktop",
      rightPanelOpen: false,
      nativeControlsInset: true,
      reserved: 224 + nativeInset,
    },
  ];
  for (const { name, reserved, ...layout } of layouts) {
    const container = document.createElement("div");
    container.style.setProperty("--workspace-native-controls-inset", `${nativeInset}px`);
    container.style.display = "flex";
    document.body.append(container);
    await using screen = await render(
      <ChatHeader
        activeThreadEnvironmentId={environmentId}
        activeThreadId={threadId}
        activeThreadTitle={"Rework the onboarding flow and the release notes ".repeat(5)}
        isServerThread
        activeProject={null}
        parentThreadLink={null}
        onOpenThread={noop}
        onNewThreadInProject={noop}
        hostsShellCorner
        onHandoff={noop}
        {...layout}
      />,
      { container },
    );
    const header = container.firstElementChild as HTMLElement;
    const title = header.querySelector("h2")!.closest("button")!;
    const seen = new Set<string>();
    for (let width = 160; width <= 1600; width += 40) {
      container.style.width = `${width}px`;
      const button = header.querySelector<HTMLElement>('button[aria-label="Handoff"]')!;
      const box = button.getBoundingClientRect();
      if (box.width === 0) {
        seen.add("hidden");
        continue;
      }
      seen.add(button.innerText.trim() === "" ? "icon" : "word");
      const at = `${name} at ${width} px`;
      expect(title.getBoundingClientRect().right, at).toBeLessThanOrEqual(box.left);
      expect(header.querySelector("h2")!.offsetWidth, at).toBeGreaterThan(48);
      expect(box.right, at).toBeLessThanOrEqual(header.getBoundingClientRect().right - reserved);
    }
    expect([...seen], name).toEqual(["hidden", "icon", "word"]);
    expect(screen.container).toBe(container);
  }
});
