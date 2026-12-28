import { EnvironmentId } from "@t3tools/contracts";
import { createPortal } from "react-dom";
import { expect, it, vi } from "vite-plus/test";
import { act, fakeTimers, render, stubGlobal, type Screen } from "../../../test/render";

const SERVER_MS = 3_000;
const mocks = vi.hoisted(() => ({
  keyConfigured: true,
  known: null as { keyConfigured: boolean } | null,
  transcribe: vi.fn(),
  cancel: vi.fn(),
  finish: (() => {}) as (take: Blob | null) => void,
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
  recordVoice: (
    _stream: unknown,
    _onPart: unknown,
    onChunk: (part: number, chunk: Blob) => void,
  ) => ({
    chunk: onChunk(0, new Blob(["take"])),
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
import { claimUnfinishedTake } from "./takeVault";
import { useVoiceHost, VoiceSlot } from "./VoiceSlot";

const environmentId = EnvironmentId.make("local");
const getUserMedia = vi.fn(async () => ({ getTracks: () => [] }));
const onText = vi.fn(() => true);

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
const mic = (screen: Screen, label: string) =>
  screen.container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
const tap = (screen: Screen, label: string) => act(() => mic(screen, label)!.click());
const button = (screen: Screen, text: string) =>
  [...screen.container.querySelectorAll("button")].find((item) => item.textContent === text);
const answer = () => act(() => vi.advanceTimersByTimeAsync(SERVER_MS));

/** The tests above leave their takes behind, as a closed page does. */
async function emptyVault() {
  const claim = () => claimUnfinishedTake(new AbortController().signal);
  for (let take = await claim(); take; take = await claim()) await take.discard();
}

/** A phone that has a microphone, for one test. */
function phone(): Disposable {
  vi.clearAllMocks();
  mocks.keyConfigured = true;
  mocks.known = null;
  mocks.transcribe.mockResolvedValue({ _tag: "Success", value: { text: "Hello there." } });
  const resources = new DisposableStack();
  resources.use(fakeTimers());
  resources.use(stubGlobal("MediaRecorder", class Recorder {}));
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });
  resources.defer(() => void Reflect.deleteProperty(navigator, "mediaDevices"));
  return resources;
}

it("listens at once while the server still answers the status call", async () => {
  using _phone = phone();
  await using screen = await render(<Composer question={false} />, { router: false });
  await tap(screen, "Dictate a prompt");
  expect(getUserMedia).toHaveBeenCalledOnce();
  expect(mic(screen, "Stop dictation")).not.toBeNull();
});

it("keeps one live take when a question card opens, and writes the words", async () => {
  using _phone = phone();
  await using screen = await render(<Composer question={false} />, { router: false });
  await tap(screen, "Dictate a prompt");
  await screen.rerender(<Composer question />);
  expect(screen.container.querySelector("section")!.contains(mic(screen, "Stop dictation"))).toBe(
    true,
  );
  expect(mocks.cancel).not.toHaveBeenCalled();
  await tap(screen, "Stop dictation");
  expect(onText).toHaveBeenCalledWith("Hello there. ");
});

it("drops the take and opens setup when the late answer says there is no key", async () => {
  using _phone = phone();
  mocks.keyConfigured = false;
  await using screen = await render(<Composer question={false} />, { router: false });
  await tap(screen, "Dictate a prompt");
  await answer();
  expect(mocks.cancel).toHaveBeenCalledOnce();
  expect(document.body.textContent).toContain("Voice setup form");
  expect(mocks.transcribe).not.toHaveBeenCalled();
});

it("never asks for the microphone when it already knows there is no key", async () => {
  using _phone = phone();
  mocks.keyConfigured = false;
  mocks.known = { keyConfigured: false };
  await using screen = await render(<Composer question={false} />, { router: false });
  await tap(screen, "Dictate a prompt");
  await answer();
  expect(getUserMedia).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain("Voice setup form");
});

it("offers a take again after the page goes away in the middle of it", async () => {
  await emptyVault();
  {
    using _phone = phone();
    await using screen = await render(<Composer question={false} />, { router: false });
    await tap(screen, "Dictate a prompt");
    expect(mic(screen, "Stop dictation")).not.toBeNull();
  }
  expect(mocks.cancel).not.toHaveBeenCalled();
  expect(mocks.transcribe).not.toHaveBeenCalled();
  await using screen = await render(<Composer question={false} />, { router: false });
  await vi.waitFor(() => expect(button(screen, "Retry")).toBeDefined());
  expect(mocks.transcribe).not.toHaveBeenCalled();
  // No network yet: the take stays, and the next retry works.
  mocks.transcribe.mockResolvedValueOnce({ _tag: "Failure", error: new Error("Offline.") });
  await act(() => button(screen, "Retry")!.click());
  await vi.waitFor(() => expect(screen.container.textContent).toContain("Offline."));
  await act(() => button(screen, "Retry")!.click());
  await vi.waitFor(() => expect(onText).toHaveBeenCalledWith("Hello there. "));
  await screen.unmount();
  await using next = await render(<Composer question={false} />, { router: false });
  await new Promise((done) => setTimeout(done, 200));
  expect(button(next, "Retry")).toBeUndefined();
});
