import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { ComposerPrimaryActions } from "./ComposerPrimaryActions";

function sendButton(sendDisabledReason: string | null, explainsBlockedSend = false) {
  return renderToStaticMarkup(
    <ComposerPrimaryActions
      compact={false}
      canOperateThread
      pendingAction={null}
      isRunning={false}
      canInterrupt={false}
      showPlanFollowUpPrompt={false}
      promptHasText
      isSendBusy={false}
      sendDisabledReason={sendDisabledReason}
      isConnecting={false}
      isEnvironmentUnavailable
      explainsBlockedSend={explainsBlockedSend}
      isPreparingWorktree={false}
      hasSendableContent
      onInterrupt={() => {}}
      onImplementPlanInNewThread={() => {}}
    />,
  );
}

it("names the real reason when no AI account is connected", () => {
  expect(sendButton("Connect an AI account to send")).toContain(
    'aria-label="Connect an AI account to send"',
  );
  expect(sendButton(null)).toContain('aria-label="Computer not connected"');
});

it("keeps a blocked send tappable when the tap can say why", () => {
  const reason = "Connect an AI account to send";
  expect(sendButton(reason)).toContain('disabled=""');
  expect(sendButton(reason, true)).not.toContain('disabled=""');
  expect(sendButton(reason, true)).toContain('aria-disabled="true"');
});
