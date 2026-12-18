import { expect, it, vi } from "vite-plus/test";

import { act, render } from "../../../test/render";
import { useSentEventLog } from "../../lib/usageAnalytics/sentEventLog";
import { useUsageAnalyticsStore } from "../../lib/usageAnalytics/usageAnalyticsStore";
import { UsageDataViewer } from "./UsageDataViewer";

function reset() {
  useSentEventLog.getState().clear();
  useUsageAnalyticsStore.setState({ installId: "old-install-id", consent: "granted" });
}

it("lists the events sent this session and shows nothing when none were sent", async () => {
  reset();
  await using screen = await render(<UsageDataViewer />);
  const button = (label: string) =>
    [...screen.container.querySelectorAll("button")].find((el) => el.textContent === label)!;
  expect(screen.container.textContent).toContain("Nothing has been sent");
  expect(button("Show").disabled).toBe(true);

  await act(async () => useSentEventLog.getState().record("feature_used", { feature: "tasks" }));
  expect(button("Show").disabled).toBe(false);
  await act(async () => button("Show").click());
  const list = screen.container.querySelector('[aria-label="Events sent this session"]');
  expect(list?.textContent).toContain("feature_used");
  expect(list?.textContent).toContain("feature=tasks");
});

it("deletes the install id locally only after a second click", async () => {
  reset();
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.spyOn(navigator.clipboard, "writeText").mockImplementation(writeText);
  await using screen = await render(<UsageDataViewer />);
  const button = (label: string) =>
    [...screen.container.querySelectorAll("button")].find((el) => el.textContent === label)!;

  await act(async () => button("Delete my data").click());
  expect(useUsageAnalyticsStore.getState().installId).toBe("old-install-id");
  await act(async () => button("Cancel").click());
  expect(button("Delete my data")).toBeDefined();

  await act(async () => button("Delete my data").click());
  await act(async () => button("Yes, delete").click());
  const state = useUsageAnalyticsStore.getState();
  expect(state.installId).not.toBe("old-install-id");
  expect(state.consent).toBe("granted");
  expect(screen.container.textContent).toContain("old-install-id");
  await act(async () => button("Copy old ID").click());
  expect(writeText).toHaveBeenCalledWith("old-install-id");
});
