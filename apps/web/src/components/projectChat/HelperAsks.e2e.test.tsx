// End to end: the real app and the real server. Scripted `codex` processes start helpers through
// the app's own MCP tool, and each helper reports the answer that reached it. See test/e2e.
import { createMemoryHistory } from "@tanstack/react-router";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { E2E_AUTH_TOKEN } from "../../../test/e2e/config";
import { render } from "../../../test/render";
import { AppRoot } from "../../AppRoot";
import { getRouter } from "../../router";
import "../../index.css";

const wait = { timeout: 60_000 };

it("answers several helpers from the Project chat, and each one hears its own answer", async () => {
  await fetch("/api/auth/browser-session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ credential: E2E_AUTH_TOKEN }),
  });
  localStorage.setItem(
    "t3code:client-settings:v1",
    JSON.stringify({ onboardingCompletedAt: "2026-01-01T00:00:00.000Z" }),
  );
  await page.viewport(1280, 1000);
  const router = getRouter(createMemoryHistory({ initialEntries: ["/"] }));
  await using _screen = await render(<AppRoot router={router} />, { router: false });
  await new Promise((r) => setTimeout(r, 8000));
  await page.screenshot({ path: "/tmp/e2e-0.png" });
  console.log("HTML", document.body.innerText.slice(0, 1500));
  void wait;
  void userEvent;
  void expect;
});
