import { createFileRoute, redirect } from "@tanstack/react-router";

import { UsagePage } from "../components/usage/UsagePage";
import { WorstCaseToggle } from "../dev/WorstCaseToggle";

export const Route = createFileRoute("/_chat/usage")({
  beforeLoad: async ({ context }) => {
    if (
      context.authGateState.status !== "authenticated" &&
      context.authGateState.status !== "hosted-static"
    ) {
      throw redirect({ to: "/pair", replace: true });
    }
  },
  component: () => (
    <>
      <UsagePage />
      <WorstCaseToggle />
    </>
  ),
});
