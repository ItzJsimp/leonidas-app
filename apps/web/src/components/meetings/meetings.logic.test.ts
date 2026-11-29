import { describe, expect, it } from "vite-plus/test";

import {
  clipRange,
  wavBlob,
  agentMention,
  filterMeetings,
  filterSegments,
  speakerNames,
  speakerParts,
  groupMeetings,
  formatClock,
  formatLength,
  isBusy,
  meetingMarkdown,
  mergeSegments,
  parseMeetingDetail,
  parseMeetingList,
  parseMeetingTemplates,
  parseLive,
  parseDetect,
  parseBufferPrefs,
  parseDiscord,
  liveTail,
  audioSummary,
  chosenApps,
  DEFAULT_CHOICE,
  parseChoice,
  parseSources,
  startBody,
} from "./meetings.logic";

const detail = parseMeetingDetail({
  id: "m1",
  title: "Plan",
  started: "2026-11-07T09:00:00Z",
  durationMs: 1_500_000,
  state: "done",
  people: ["Me", "Sam"],
  folder: "C:/meetings/m1",
  note: {
    summary: ["Ship Friday."],
    decisions: [{ t: 3, text: "Use Groq" }],
    action_items: [{ owner: "Sam", task: "Send the deck", t: 9 }],
  },
  transcript: [
    { speaker_key: "Me", t0: 0, text: "Hello" },
    { speaker_key: "Me", t0: 4, text: "again" },
    { speaker_key: "Sam", t0: 65, text: "Hi" },
    { speaker_key: "Sam", t0: 70, text: "  " },
  ],
})!;

describe("meetings.logic", () => {
  it("reads saved templates and rejects malformed or duplicate template choices", () => {
    expect(parseMeetingDetail({ id: "a", template: "client-call" })?.meeting.template).toBe(
      "client-call",
    );
    expect(parseMeetingDetail({ id: "a" })?.meeting.template).toBe("default");
    expect(
      parseMeetingTemplates({
        items: [
          { id: "default", name: "Standard notes" },
          { id: "default", name: "Duplicate" },
          { id: "broken" },
          null,
          { id: "brainstorm", name: "Brainstorm" },
        ],
      }),
    ).toEqual([
      { id: "default", name: "Standard notes" },
      { id: "brainstorm", name: "Brainstorm" },
    ]);
    expect(parseMeetingTemplates(null)).toEqual([]);
  });
  it("skips rows with no id and defaults a missing title and state", () => {
    const items = parseMeetingList({ items: [{ title: "no id" }, { id: "a" }, 5] });
    expect(items.map((item) => [item.id, item.title, item.state])).toEqual([
      ["a", "Untitled meeting", "done"],
    ]);
  });

  it("merges one speaker's lines and drops empty ones", () => {
    expect(mergeSegments(detail.segments).map((s) => [s.speaker, s.text])).toEqual([
      ["Me", "Hello again"],
      ["Sam", "Hi"],
    ]);
  });

  it("writes notes above the transcript", () => {
    const md = meetingMarkdown(detail);
    expect(md).toContain("## Decisions\n\n- Use Groq");
    expect(md).toContain("- Sam: Send the deck");
    expect(md.indexOf("## Summary")).toBeLessThan(md.indexOf("## Transcript"));
    expect(md).toContain("**Sam** (01:05): Hi");
  });

  it("formats length and clock", () => {
    expect(formatLength(20_000)).toBe("Under 1 min");
    expect(formatLength(25 * 60_000)).toBe("25 min");
    expect(formatLength(150 * 60_000)).toBe("2 h 30 min");
    expect(formatClock(3725)).toBe("1:02:05");
  });

  it("filters by title, app and people, and flags busy meetings", () => {
    const items = parseMeetingList({
      items: [
        { id: "a", title: "Roblox", people: ["Sam"] },
        { id: "b", title: "Sales", app: "Zoom", state: "transcribing" },
      ],
    });
    expect(filterMeetings(items, "sam").map((i) => i.id)).toEqual(["a"]);
    expect(filterMeetings(items, "ZOOM").map((i) => i.id)).toEqual(["b"]);
    expect(items.map(isBusy)).toEqual([false, true]);
  });

  it("builds the agent line from the folder", () => {
    expect(agentMention(detail)).toContain("in C:/meetings/m1");
  });

  it("combines meeting filters with search and clears them with All", () => {
    const items = parseMeetingList({
      items: [
        { id: "a", title: "Planning", app: "Discord", pinned: true, hasTranscript: true },
        { id: "b", title: "Planning", app: "discord.exe", pinned: false, hasTranscript: false },
        { id: "c", title: "Sales", app: "Zoom", pinned: true, hasTranscript: false },
      ],
    });
    expect(filterMeetings(items, "", ["discord"]).map((i) => i.id)).toEqual(["a", "b"]);
    expect(filterMeetings(items, "", ["kept"]).map((i) => i.id)).toEqual(["a", "c"]);
    expect(filterMeetings(items, "", ["missing"]).map((i) => i.id)).toEqual(["b", "c"]);
    expect(filterMeetings(items, "planning", ["discord", "kept"]).map((i) => i.id)).toEqual(["a"]);
    expect(filterMeetings(items, "sales", ["discord", "missing"])).toEqual([]);
    expect(filterMeetings(items, "", [])).toEqual(items);
  });

  it("reads the live view and clamps levels", () => {
    const live = parseLive({
      recording: true,
      phase: "recording",
      elapsedMs: 5000,
      levels: { me: 2, them: -1 },
      segments: [
        { track: "them", t0: 1, text: "Hi" },
        { speaker_key: "Me", t0: 2, text: "" },
        { speaker_key: "Me", t0: 3, text: "Yes" },
      ],
      notices: ["Call audio is not recorded: no device", 7],
    });
    expect(live.levels).toEqual({ me: 1, them: 0 });
    expect(liveTail(live, 1).map((s) => [s.speaker, s.text])).toEqual([["Me", "Yes"]]);
    expect(live.notices).toHaveLength(1);
    expect(parseLive(null).recording).toBe(false);
    expect(live.paused).toBe(false);
    expect(parseLive({ recording: true, paused: true }).paused).toBe(true);
    expect(parseLive({ recording: true, paused: "yes" }).paused).toBe(false);
  });

  it("reads the detect and Discord replies without trusting their shape", () => {
    expect(parseDetect({ app: "Discord" })).toBe("Discord");
    expect(parseDetect({ app: null })).toBeNull();
    expect(parseDiscord({ configured: true, connected: true, user: { username: "jake" } })).toEqual(
      {
        configured: true,
        connected: true,
        user: "jake",
      },
    );
    expect(parseDiscord("x").connected).toBe(false);
  });
});

describe("groupMeetings", () => {
  const now = new Date("2026-11-07T12:00:00");
  const item = (id: string, started: string) =>
    ({ id, started }) as unknown as Parameters<typeof groupMeetings>[0][number];

  it("groups the last week, then each month, in list order", () => {
    const groups = groupMeetings(
      [
        item("a", "2026-11-05T10:00:00"),
        item("b", "2026-10-21T10:00:00"),
        item("c", "2026-10-02T10:00:00"),
        item("d", "2025-12-01T10:00:00"),
      ],
      now,
    );
    expect(groups.map((g) => [g.label, g.items.map((i) => i.id)])).toEqual([
      ["This week", ["a"]],
      ["October", ["b", "c"]],
      ["December 2025", ["d"]],
    ]);
  });

  it("puts a meeting with no valid date under Earlier", () => {
    expect(groupMeetings([item("x", "nope")], now)[0]?.label).toBe("Earlier");
  });
});

describe("audio sources", () => {
  const sources = parseSources({
    mics: [
      { id: "m1", name: "Headset", default: true },
      { id: "m2", name: "Desk mic", default: false },
      { name: "no id" },
    ],
    outputs: [{ id: "o1", name: "Speakers", default: true }],
    apps: [
      { name: "Discord", pid: 4, playing: true },
      { name: "Discord", pid: 5, playing: false },
      { name: "Spotify", pid: 6, playing: true },
    ],
    perApp: true,
  });

  it("reads devices and apps, and drops rows without an id or name", () => {
    expect(sources.mics.map((mic) => mic.id)).toEqual(["m1", "m2"]);
    expect(sources.apps.map((app) => app.name)).toEqual(["Discord", "Spotify"]);
    expect(parseSources(null)).toEqual({ mics: [], outputs: [], apps: [], perApp: false });
  });

  it("records the detected call app with the chosen apps", () => {
    expect(chosenApps(DEFAULT_CHOICE, "Discord", sources)).toEqual(["Discord"]);
    expect(chosenApps({ ...DEFAULT_CHOICE, apps: ["Spotify"] }, "Discord", sources)).toEqual([
      "Spotify",
      "Discord",
    ]);
    expect(chosenApps({ ...DEFAULT_CHOICE, apps: ["Discord"] }, "Discord", sources)).toEqual([
      "Discord",
    ]);
  });

  it("records all computer audio when asked, when no app is chosen, or without per-app support", () => {
    expect(chosenApps({ ...DEFAULT_CHOICE, all: true }, "Discord", sources)).toEqual([]);
    expect(chosenApps(DEFAULT_CHOICE, null, sources)).toEqual([]);
    expect(chosenApps(DEFAULT_CHOICE, "Discord", { ...sources, perApp: false })).toEqual([]);
  });

  it("sends the mic and apps, and the speaker only for all computer audio", () => {
    const choice = { mic: "m2", output: "o1", apps: ["Spotify"], all: false };
    expect(startBody(choice, null, sources)).toEqual({ mic: "m2", apps: ["Spotify"] });
    expect(startBody({ ...choice, all: true }, null, sources)).toEqual({ mic: "m2", output: "o1" });
  });

  it("leaves out a saved device that is not connected now", () => {
    const choice = { mic: "gone", output: "gone", apps: [], all: false };
    expect(startBody(choice, null, sources)).toEqual({});
  });

  it("describes the choice in one line", () => {
    expect(audioSummary(DEFAULT_CHOICE, "Discord", sources)).toBe("Default mic + Discord");
    expect(audioSummary({ ...DEFAULT_CHOICE, mic: "m2" }, null, sources)).toBe(
      "Desk mic + all computer audio",
    );
  });

  it("falls back to the default choice for bad saved data", () => {
    expect(parseChoice("not json")).toEqual(DEFAULT_CHOICE);
    expect(parseChoice(null)).toEqual(DEFAULT_CHOICE);
    expect(parseChoice('{"mic":"m1","apps":["Discord",3],"all":true}')).toEqual({
      mic: "m1",
      output: null,
      apps: ["Discord"],
      all: true,
    });
  });
});

describe("speakers and transcript search", () => {
  const lines = [
    { speaker: "Me", t0: 0, text: "Ship the Friday build" },
    { speaker: "Speaker 2 + Me", t0: 5, text: "Yes" },
    { speaker: "Gersi", t0: 9, text: "Budget is fine" },
  ];

  it("lists each speaker once, overlap lines split into their parts", () => {
    expect(speakerParts("Jake + Gersi")).toEqual(["Jake", "Gersi"]);
    expect(speakerNames(lines)).toEqual(["Me", "Speaker 2", "Gersi"]);
  });

  it("filters lines by text or speaker, ignoring case and spaces", () => {
    expect(filterSegments(lines, "  FRIDAY ")).toEqual([lines[0]]);
    expect(filterSegments(lines, "gersi")).toEqual([lines[2]]);
    expect(filterSegments(lines, "")).toBe(lines);
    expect(filterSegments(lines, "nothing here")).toEqual([]);
  });
});

describe("clip helpers", () => {
  it("plays a line from its start to its end, and never over 60 s", () => {
    expect(clipRange({ speaker: "Me", t0: 5, t1: 9, text: "x" })).toEqual({ from: 5, to: 9 });
    expect(clipRange({ speaker: "Me", t0: 5, text: "x" })).toEqual({ from: 5, to: 20 });
    expect(clipRange({ speaker: "Me", t0: 5, t1: 500, text: "x" })).toEqual({ from: 5, to: 65 });
  });

  it("keeps the end of the last line when lines merge", () => {
    const merged = mergeSegments([
      { speaker: "Me", t0: 0, t1: 4, text: "a" },
      { speaker: "Me", t0: 4, t1: 9, text: "b" },
    ]);
    expect(merged).toEqual([{ speaker: "Me", t0: 0, t1: 9, text: "a b" }]);
  });

  it("decodes a clip", async () => {
    const blob = wavBlob("UklGRg==");
    expect(blob.type).toBe("audio/wav");
    expect(blob.size).toBe(4);
  });
});

describe("parseBufferPrefs", () => {
  it("reads the saved setting and falls back to ask, 30 min", () => {
    expect(parseBufferPrefs({ mode: "always", windowMin: 45 })).toEqual({
      mode: "always",
      windowMin: 45,
    });
    expect(parseBufferPrefs({ mode: "off", windowMin: 0 })).toEqual({ mode: "off", windowMin: 30 });
    expect(parseBufferPrefs(null)).toEqual({ mode: "ask", windowMin: 30 });
  });
});

describe("parseLive for an armed replay buffer", () => {
  it("reads the phase, the window and how full it is", () => {
    const live = parseLive({ phase: "armed", recording: false, windowS: 1800, fill: 0.62 });
    expect(live).toMatchObject({ phase: "armed", recording: false, windowMin: 30, fillPct: 62 });
  });
});
