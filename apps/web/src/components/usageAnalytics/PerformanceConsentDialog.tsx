import { ensureLocalApi } from "../../localApi";
import {
  USAGE_PRIVACY_URL,
  useUsageAnalyticsStore,
} from "../../lib/usageAnalytics/usageAnalyticsStore";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";

/** Second question, asked on its own. Declining here never changes the Usage answer. */
export function PerformanceConsentDialog() {
  const consent = useUsageAnalyticsStore((state) => state.performanceConsent);
  const setConsent = useUsageAnalyticsStore((state) => state.setPerformanceConsent);
  if (consent !== "unknown") return null;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) setConsent("declined");
      }}
    >
      <DialogPopup className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Help keep Leonidas fast?</DialogTitle>
          <DialogDescription>
            Share crash and speed numbers so we can find slow screens and fix them. This is separate
            from the usage question.
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>We send: when the app crashed and which error type was shown.</li>
            <li>
              We send: how long the app took to start and how fast screens and replies were, with
              rough groups for your app build, system and screen size.
            </li>
            <li>
              We never send: your messages, replies, code, file names, folder paths or keys. We use
              a random ID with no name, email or account.
            </li>
          </ul>
          <p className="mt-3 text-sm text-muted-foreground">
            You can change this at any time in Settings, General.{" "}
            <button
              type="button"
              className="relative touch-hit underline"
              onClick={() => void ensureLocalApi().shell.openExternal(USAGE_PRIVACY_URL)}
            >
              Read the privacy notice
            </button>
          </p>
        </DialogPanel>
        <DialogFooter>
          <Button variant="outline" onClick={() => setConsent("declined")}>
            Decline
          </Button>
          <Button onClick={() => setConsent("granted")}>Yes, share speed data</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
