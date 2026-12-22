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
