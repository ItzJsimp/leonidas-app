// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, expect, it, vi } from "vite-plus/test";
import { newGuidanceProfile, type GuidanceProfile } from "../../onboarding/guidance.logic";

const mocks = vi.hoisted(() => ({
  profile: null as GuidanceProfile | null,
  save: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  useParams: () => ({ environmentId: "test" }),
  useLocation: () => "/test/thread",
}));
vi.mock("../../state/environments", () => ({ usePrimaryEnvironmentId: () => "test" }));
vi.mock("../../onboarding/aiLevelSync", () => ({ useAiLevelServerSync: () => {} }));
vi.mock("../../onboarding/useGuidanceProfile", () => ({
  useGuidanceProfile: () => [mocks.profile, mocks.save],
}));
vi.mock("../../hooks/useLocalStorage", () => ({ useLocalStorage: () => ["~/Test AIOS", vi.fn()] }));
vi.mock("../ui/dialog", () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    open ? <div>{children}</div> : null,
  DialogPopup: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h1>{children}</h1>,
  DialogDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
  DialogPanel: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
import { GuidanceCoach } from "./GuidanceCoach";
import { openGuide } from "./guideEvents";
let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  vi.clearAllMocks();
  mocks.profile = newGuidanceProfile("new", new Date());
  mocks.save.mockImplementation(
    (update: GuidanceProfile | ((current: GuidanceProfile) => GuidanceProfile)) => {
      mocks.profile = typeof update === "function" ? update(mocks.profile!) : update;
    },
  );
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
async function render() {
  await act(async () => root.render(<GuidanceCoach />));
}
it("shows no tip of its own until the user opens the guide", async () => {
  await render();
  expect(container.textContent).toBe("");
  await act(async () => openGuide());
  expect(container.textContent).toContain("AI experience");
});
it("removes its clock timer when unmounted", async () => {
  vi.useFakeTimers();
  await render();
  expect(vi.getTimerCount()).toBeGreaterThan(0);
  await act(async () => root.render(null));
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
});
