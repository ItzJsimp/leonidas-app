// @vitest-environment jsdom
import { EnvironmentId } from "@t3tools/contracts";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createPortal } from "react-dom";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

const SERVER_MS = 3_000;
const mocks = vi.hoisted(() => ({
  keyConfigured: true,
  known: null as { keyConfigured: boolean } | null,
  transcribe: vi.fn(),
  cancel: vi.fn(),
  finish: (_: Blob | null) => {},
}));
vi.mock("@effect/atom-react", () => ({ useAtomValue: () => true }));
vi.mock("@t3tools/client-runtime/state/runtime", () => ({
  executeAtomQuery: () =>
    new Promise((done) =>
      setTimeout(
        () => done({ _tag: "Success", value: { keyConfigured: mocks.keyConfigured } }),
        SERVER_MS,
      ),
    ),
  isAtomCommandInterrupted: () => false,
  squashAtomCommandFailure: (result: { error: unknown }) => result.error,
}));
vi.mock("../../rpc/atomRegistry", () => ({ appAtomRegistry: {} }));
vi.mock("../../state/query", () => ({
  useEnvironmentQuery: (query: string | null) => ({
    data: query === "status" ? mocks.known : null,
  }),
}));
vi.mock("../../state/scribe", () => ({
  scribeLive: () => "live",
  scribeStart: { permissionAtom: () => null },
  scribeStop: {},
}));
vi.mock("../../state/server", () => ({
  serverEnvironment: {
    voiceStatus: () => "status",
    transcribeVoice: { permissionAtom: () => null },
    clearVoiceKey: { permissionAtom: () => null },
  },
}));
vi.mock("../../state/use-atom-command", () => ({ useAtomCommand: () => mocks.transcribe }));
vi.mock("../split/splitPaneContext", () => ({ useSplitPane: () => ({ active: true }) }));
vi.mock("./VoiceSetup", () => ({ VoiceSetup: () => <p>Voice setup form</p> }));
vi.mock("./DiscordTip", () => ({
  DiscordTip: () => null,
  shouldShowDiscordTip: async () => false,
}));
vi.mock("./DiscordWalkthrough", () => ({ DiscordWalkthrough: () => null }));
vi.mock("./ScribePill", () => ({ ScribePill: () => null }));
vi.mock("./recordVoice", () => ({
  voiceAudioBase64: async () => "AAAA",
  recordVoice: () => ({
    result: new Promise<Blob | null>((done) => (mocks.finish = done)),
    level: () => 0,
    stop: () => mocks.finish(new Blob(["take"])),
    cancel: () => {
      mocks.cancel();
      mocks.finish(null);
    },
  }),
}));
import { ComposerVoiceButton } from "./ComposerVoiceButton";
import { useVoiceHost, VoiceSlot } from "./VoiceSlot";

const environmentId = EnvironmentId.make("local");
const getUserMedia = vi.fn(async () => ({ getTracks: () => [] }));
const onText = vi.fn(() => true);
let root: Root;
let container: HTMLDivElement;

/** The composer in small: the question card and the usual footer are different rows. */
function Composer({ question }: { question: boolean }) {
  const host = useVoiceHost();
  return (
    <>
      {question ? (
        <section aria-label="Question">
          <VoiceSlot host={host} />
        </section>
      ) : (
        <footer>
          <VoiceSlot host={host} />
        </footer>
      )}
      {createPortal(
        <ComposerVoiceButton environmentId={environmentId} disabled={false} onText={onText} />,
        host,
      )}
    </>
  );
}
const show = (question: boolean) => act(async () => root.render(<Composer question={question} />));
const mic = (label: string) =>
  container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
const tap = (label: string) => act(async () => mic(label)!.click());

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  mocks.keyConfigured = true;
  mocks.known = null;
  mocks.transcribe.mockResolvedValue({ _tag: "Success", value: { text: "Hello there." } });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("MediaRecorder", class {});
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("listens at once while the server still answers the status call", async () => {
  await show(false);
  await tap("Dictate a prompt");
  expect(getUserMedia).toHaveBeenCalledOnce();
  expect(mic("Stop dictation")).not.toBeNull();
});

it("keeps one live take when a question card opens, and writes the words", async () => {
  await show(false);
  await tap("Dictate a prompt");
  await show(true);
  expect(container.querySelector("section")!.contains(mic("Stop dictation"))).toBe(true);
  expect(mocks.cancel).not.toHaveBeenCalled();
  await tap("Stop dictation");
  expect(onText).toHaveBeenCalledWith("Hello there. ");
});

it("drops the take and opens setup when the late answer says there is no key", async () => {
  mocks.keyConfigured = false;
  await show(false);
  await tap("Dictate a prompt");
  await act(async () => vi.advanceTimersByTimeAsync(SERVER_MS));
  expect(mocks.cancel).toHaveBeenCalledOnce();
  expect(document.body.textContent).toContain("Voice setup form");
  expect(mocks.transcribe).not.toHaveBeenCalled();
});

it("never asks for the microphone when it already knows there is no key", async () => {
  mocks.keyConfigured = false;
  mocks.known = { keyConfigured: false };
  await show(false);
  await tap("Dictate a prompt");
  await act(async () => vi.advanceTimersByTimeAsync(SERVER_MS));
  expect(getUserMedia).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain("Voice setup form");
});
