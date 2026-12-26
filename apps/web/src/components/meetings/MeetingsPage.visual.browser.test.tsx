import "~/index.css";
import { describe, it, vi } from "vite-plus/test";

vi.mock("~/hooks/useUrlState");
import { page } from "vite-plus/test/browser";

import { render } from "../../../test/render";

const mocks = vi.hoisted(() => ({
  call: vi.fn(),
}));

vi.mock("~/state/environments", () => ({ usePrimaryEnvironmentId: () => "env" }));
vi.mock("../twoState/WindowHeader", () => ({
  WindowHeader: (props: { title: string; count?: number }) => (
    <div className="px-4 py-3 text-sm font-semibold">
      {props.title} <span className="text-muted-foreground">{props.count}</span>
    </div>
  ),
}));
vi.mock("./useMeetingsCall", () => ({ useMeetingsCall: () => mocks.call }));

import { MeetingsPage } from "./MeetingsPage";

const OUT = import.meta.env.VITE_SCREENSHOT_DIR as string | undefined;
const row = (id: string, title: string, app: string, mins: number, ago: number) => ({
  id,
  title,
  started: new Date(Date.now() - ago * 86_400_000).toISOString(),
  durationMs: mins * 60_000,
  state: "done",
  app,
  people: ["Jake", "vMobx", "Gersi"],
  hasTranscript: true,
  hasAudio: false,
  pinned: false,
  notesState: "done",
});
const items = [
  row("a", "UI/UX and AIOS Improvements", "Discord", 43, 0),
  row("b", "Meeting Summary", "Discord", 63, 12),
  row("c", "Team sync on project and logistics", "Discord", 13, 13),
];
const sources = {
  mics: [{ id: "m1", name: "Blue Yeti USB Microphone", default: true }],
  outputs: [],
  apps: [
    { name: "Discord", pid: 1, playing: true },
    { name: "Spotify", pid: 2, playing: true },
    { name: "Google Chrome", pid: 3, playing: true },
  ],
  perApp: true,
};
const live = (recording: boolean) => ({
  recording,
  phase: recording ? "recording" : null,
  elapsedMs: 134_000,
  paused: false,
  levels: { me: 0.4, them: 0.75 },
  segments: [
    {
      speaker_key: "Jake",
      t0: 4,
      text: "Okay, can you hear me? I want to test the new audio picker.",
    },
    {
      speaker_key: "vMobx",
      t0: 11,
      text: "Loud and clear. Is Spotify getting into the recording?",
    },
    { speaker_key: "Jake", t0: 16, text: "It should not. Only Discord and my mic are ticked." },
  ],
  pending: 0,
  failed: 0,
  notices: [],
});

let recording = false;
let discord: unknown = { configured: false, connected: false };
mocks.call.mockImplementation(async (method: string, path: string) => {
  if (method === "POST" && path === "start") {
    recording = true;
    return { ok: true, value: {} };
  }
  if (path === "") return { ok: true, value: { items } };
  if (path === "templates")
    return { ok: true, value: { items: [{ id: "default", name: "Standard notes" }] } };
  if (path === "sources") return { ok: true, value: sources };
  if (path === "detect") return { ok: true, value: { app: "Discord" } };
  if (path === "live") return { ok: true, value: live(recording) };
  if (path === "discord") return { ok: true, value: discord };
  if (path === "buffer/settings") return { ok: true, value: { mode: "ask", windowMin: 30 } };
  return { ok: true, value: {} };
});

const shot = (name: string) => page.screenshot({ path: `${OUT}/${name}.png` });
const settle = () => new Promise((resolve) => setTimeout(resolve, 600));

describe.skipIf(!OUT)("Meetings tab screenshots", () => {
  it("idle, audio list and Discord setup", async () => {
    recording = false;
    document.documentElement.classList.add("dark");
    await page.viewport(1312, 832);
    await using _screen = await render(
      <div className="flex h-[832px] w-[1312px] flex-col bg-background text-foreground">
        <MeetingsPage />
      </div>,
    );
    await settle();
    await shot("1-idle");
    await page.getByRole("button", { name: "Audio for this meeting" }).click();
    await settle();
    await shot("2-audio-list");
    await page.getByRole("button", { name: "Set up" }).first().click();
    await settle();
    await shot("3-discord-setup");
  });

  it("recording", async () => {
    recording = false;
    document.documentElement.classList.add("dark");
    await page.viewport(1312, 832);
    await using _screen = await render(
      <div className="flex h-[832px] w-[1312px] flex-col bg-background text-foreground">
        <MeetingsPage />
      </div>,
    );
    await settle();
    await page.getByRole("button", { name: "Record meeting" }).click();
    await new Promise((resolve) => setTimeout(resolve, 7000));
    await shot("4-recording");
  });

  it("connected card and a narrow window", async () => {
    recording = false;
    document.documentElement.classList.add("dark");
    discord = { configured: true, connected: true, user: { username: "vMobx" } };
    await page.viewport(390, 844);
    await using _screen = await render(
      <div className="flex h-[844px] w-[390px] flex-col bg-background text-foreground">
        <MeetingsPage />
      </div>,
    );
    await settle();
    await shot("5-narrow-idle");
    discord = { configured: false, connected: false };
  });
});
