import { assert, describe, expect, it, vi } from "@effect/vitest";

import {
  BLANK_SEARCH,
  newUnread,
  previewKind,
  applyRecipient,
  recipientSuggestions,
  changeTargets,
  findCode,
  searchQuery,
  forwardFields,
  formatMailWhen,
  groupByThread,
  pagerText,
  queueSend,
  recipientLabel,
  replyFields,
  replyDraftFor,
  senderLabel,
  splitLinks,
  triageActions,
} from "./mail.logic";

describe("splitLinks", () => {
  it("turns addresses into links and shortens long ones", () => {
    const long = `https://www.shop.test/track?id=${"a".repeat(60)}`;
    const got = splitLinks(`Track: ${long}. Or https://shop.test/a.`);
    expect(got.map((p) => p.text)).toEqual([
      "Track: ",
      "shop.test/…",
      ". Or ",
      "https://shop.test/a",
      ".",
    ]);
    expect(got[1]!.href).toBe(long);
  });
});

describe("replyDraftFor", () => {
  const msg = (fromAddress: string, subject: string) => ({ fromAddress, subject });
  it("answers the last message that is not from this mailbox", () => {
    const got = replyDraftFor("jake@x.test", "Spring shoot", [
      msg("sam@y.test", "Spring shoot"),
      msg("Jake@X.test", "Re: Spring shoot"),
    ]);
    expect(got).toMatchObject({ to: "sam@y.test", subject: "Re: Spring shoot" });
  });
  it("does not stack Re: prefixes", () => {
    const got = replyDraftFor("jake@x.test", "re: Hello", [msg("sam@y.test", "re: Hello")]);
    expect(got.subject).toBe("re: Hello");
  });
  it("keeps the subject on one line", () => {
    const got = replyDraftFor("jake@x.test", "Hi\r\nBcc: x@y.test", [msg("sam@y.test", "Hi")]);
    expect(got.subject).toBe("Re: Hi Bcc: x@y.test");
  });
  it("uses the first message when every message is from this mailbox", () => {
    const got = replyDraftFor("jake@x.test", "Note", [msg("jake@x.test", "Note")]);
    expect(got.to).toBe("jake@x.test");
  });
  it("gives a subject for an empty one", () => {
    expect(replyDraftFor("a@b.test", "", [msg("s@t.test", "")]).subject).toBe("Re: (no subject)");
  });
});

const now = new Date(2026, 11, 4, 15, 0).getTime();

describe("formatMailWhen", () => {
  it("shows the time for mail from today", () => {
    expect(formatMailWhen(new Date(2026, 11, 4, 9, 2).toISOString(), now)).toMatch(/9:02/);
  });
  it("shows a short weekday inside a week", () => {
    expect(formatMailWhen(new Date(2026, 11, 2, 9, 2).toISOString(), now)).toBe("Wed");
  });
  it("shows the date after a week", () => {
    expect(formatMailWhen(new Date(2026, 10, 20, 9, 2).toISOString(), now)).toBe("Nov 20");
  });
  it("returns nothing for a bad date", () => {
    expect(formatMailWhen("nope", now)).toBe("");
  });
});

describe("senderLabel", () => {
  it("falls back to the address", () => {
    expect(senderLabel("  ", "a@b.test")).toBe("a@b.test");
    expect(senderLabel("Sam", "a@b.test")).toBe("Sam");
  });
});

describe("pagerText", () => {
  it("counts conversations after the earlier pages, and shows the total only when known", () => {
    expect(pagerText(0, 40)).toBe("1 to 40");
    expect(pagerText(80, 41, 121)).toBe("81 to 121 of 121");
    expect(pagerText(0, 0)).toBe("");
  });
});

describe("triageActions", () => {
  const names = (folder: string) => triageActions(folder).map((a) => a.action);

  it("offers Archive, Report spam and Delete in a normal folder", () => {
    expect(names("INBOX")).toEqual(["archive", "spam", "trash"]);
    expect(names("Label_7")).toEqual(["archive", "spam", "trash"]);
  });

  it("lets Spam and Trash send mail back, and never offers a no-op", () => {
    expect(triageActions("SPAM")).toEqual([
      { action: "inbox", label: "Not spam" },
      { action: "trash", label: "Delete" },
    ]);
    expect(triageActions("TRASH")).toEqual([{ action: "inbox", label: "Move to inbox" }]);
  });
});

describe("recipientLabel", () => {
  it("says me for this mailbox", () => {
    expect(recipientLabel("Sam <SAM@example.test>", "sam@example.test")).toBe("me");
    expect(recipientLabel("a@b.test", "sam@example.test")).toBe("a@b.test");
  });
});

const row = (id: string, threadId: string, labelIds: string[], unread = false) =>
  ({
    id,
    threadId,
    fromName: "",
    fromAddress: "a@b.test",
    subject: "s",
    snippet: "",
    date: "2026-01-01T00:00:00.000Z",
    unread,
    hasAttachment: false,
    labelIds,
  }) as const;

describe("groupByThread", () => {
  it("makes one row per conversation, newest message first", () => {
    const groups = groupByThread([
      row("m3", "t1", ["INBOX", "STARRED"], true),
      row("m2", "t2", ["INBOX"]),
      row("m1", "t1", ["INBOX", "STARRED"]),
    ]);
    expect(groups.map((g) => [g.threadId, g.latest.id, g.ids.length])).toEqual([
      ["t1", "m3", 2],
      ["t2", "m2", 1],
    ]);
    const [first] = groups;
    expect(changeTargets(first!, "star")).toEqual(["m3"]);
    expect(changeTargets(first!, "unstar")).toEqual(["m3", "m1"]);
    expect(changeTargets(first!, "read")).toEqual(["m3"]);
    expect(changeTargets(first!, "archive")).toEqual(["m3", "m1"]);
  });
});

const original = {
  fromName: "Sam Rivera",
  fromAddress: "sam@northpeak.example",
  date: "2026-12-13T16:02:00.000Z",
  to: "jake@x.test",
  subject: "Spring shoot",
  bodyText: "Hi\nSee the brief.",
  snippet: "",
  attachmentNames: ["brief.pdf"],
  rfcMessageId: "<a1@northpeak.example>",
  references: "<z0@northpeak.example>",
};

describe("replyFields and forwardFields", () => {
  it("answers the other person in the same thread, quoting them", () => {
    const got = replyFields("jake@x.test", "Spring shoot", [original], "t1");
    expect(got).toMatchObject({
      to: "sam@northpeak.example",
      subject: "Re: Spring shoot",
      threadId: "t1",
      inReplyTo: "<a1@northpeak.example>",
      references: "<z0@northpeak.example>",
    });
    expect(got.body).toContain("Sam Rivera wrote:\n> Hi\n> See the brief.");
  });

  it("forwards into a new conversation and says attachments are left out", () => {
    const got = forwardFields("Spring shoot", [original]);
    expect(got.subject).toBe("Fwd: Spring shoot");
    expect(got.to).toBe("");
    expect(got.threadId).toBeUndefined();
    expect(got.body).toContain("---------- Forwarded message ---------");
    expect(got.hint).toBe("Attachments are not included.");
  });
});

describe("queueSend", () => {
  it("runs after the delay, and not at all once cancelled", () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const cancel = queueSend(run, 5000);
    vi.advanceTimersByTime(4999);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
    const second = vi.fn();
    queueSend(second, 5000)();
    vi.advanceTimersByTime(10_000);
    expect(second).not.toHaveBeenCalled();
    void cancel;
    vi.useRealTimers();
  });
});

describe("findCode", () => {
  it("reads the code from a Kalshi style subject", () => {
    assert.equal(
      findCode("2214 is your Kalshi registration code", "© 2026 Kalshi Inc. PO Box 30972"),
      "2214",
    );
  });
  it("reads a split or lettered code from the body", () => {
    assert.equal(findCode("Sign in", "Your verification code is 123-456."), "123456");
    assert.equal(findCode("Your login", "Use code AB12CD to log in"), "AB12CD");
  });
  it("does not take the year of a date or a copyright line for a code", () => {
    assert.equal(findCode("Security alert", "New sign-in on December 24, 2026 at 9:02 AM"), null);
    assert.equal(findCode("Verify your email", "Click to verify. © 2026 Acme Inc."), null);
    assert.equal(
      findCode("Hello", "On Dec 24, 2026 you asked for a code. Your code is 5521."),
      "5521",
    );
    assert.equal(findCode("Hello", "Your code is 2026"), "2026");
  });
  it("ignores numbers with no code word near them", () => {
    assert.equal(findCode("Order 55123 shipped", "Track order 55123 today"), null);
  });
});

describe("searchQuery", () => {
  it("builds Gmail search text from the form", () => {
    assert.equal(
      searchQuery({
        ...BLANK_SEARCH,
        from: "sam@x.test",
        subject: "rent due",
        without: "promo",
        hasAttachment: true,
        within: "7d",
      }),
      "from:sam@x.test subject:(rent due) -{promo} has:attachment newer_than:7d",
    );
    assert.equal(searchQuery(BLANK_SEARCH), "");
  });
});

describe("recipient suggestions", () => {
  const people = [
    { name: "Sam Rivera", address: "rivera@example.test" },
    { name: "Ana Diaz", address: "ana@x.test" },
    { name: "", address: "samuel@y.test" },
  ];
  it("matches the word after the last comma by name or address", () => {
    assert.deepEqual(
      recipientSuggestions("ana@x.test, sa", people).map((p) => p.address),
      ["rivera@example.test", "samuel@y.test"],
    );
    assert.deepEqual(recipientSuggestions("s", people), []);
    assert.deepEqual(recipientSuggestions("ana@x.test, an", people), []);
  });
  it("puts the chosen address in place of the typed word", () => {
    assert.equal(
      applyRecipient("ana@x.test, sa", "rivera@example.test"),
      "ana@x.test, rivera@example.test, ",
    );
  });
});

describe("previewKind", () => {
  it("opens PDFs and pictures, and saves everything else", () => {
    assert.equal(previewKind("application/pdf", "a.bin"), "pdf");
    assert.equal(previewKind("application/octet-stream", "Invoice.PDF"), "pdf");
    assert.equal(previewKind("image/jpeg", "photo"), "image");
    assert.equal(previewKind("application/zip", "files.zip"), null);
  });
});

describe("newUnread", () => {
  const mail = (id: string, unread = true) =>
    ({
      id,
      threadId: id,
      fromName: "",
      fromAddress: "a@b.test",
      subject: id,
      snippet: "",
      date: "2026-12-17T10:00:00.000Z",
      unread,
      hasAttachment: false,
      labelIds: ["INBOX"],
    }) as const;
  it("learns the inbox first, then reports only new unread mail once", () => {
    const first = newUnread(null, [mail("m1"), mail("m2")]);
    assert.deepEqual(first.fresh, []);
    const second = newUnread(first.seen, [mail("m3"), mail("m4", false), mail("m1")]);
    assert.deepEqual(
      second.fresh.map((m) => m.id),
      ["m3"],
    );
    assert.deepEqual(newUnread(second.seen, [mail("m3")]).fresh, []);
  });
});
