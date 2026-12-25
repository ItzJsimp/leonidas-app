import { describe, expect, it } from "vite-plus/test";

import { SKIPPED_ANSWER } from "../../pendingUserInput";
import { answerText, permissionChoices } from "./helperAsk.logic";

const names = (choices: ReadonlyArray<{ label: string }>) => choices.map(({ label }) => label);

describe("permissionChoices", () => {
  it("puts Allow and Deny first and keeps wider answers behind More", () => {
    const { main, more } = permissionChoices({});
    expect(names(main)).toEqual(["Allow", "Deny"]);
    expect(names(more)).toEqual(["Always allow in this helper's chat", "Cancel request"]);
  });

  it("uses one pair of words for every provider, and keeps a label that says more", () => {
    const { main, more } = permissionChoices({
      options: [
        { decision: "cancel", label: "Cancel" },
        { decision: "decline", label: "Decline" },
        { decision: "acceptForSession", label: "Allow all edits this session", warning: "Wide." },
        { decision: "accept", label: "Approve" },
      ],
    });
    expect(names(main)).toEqual(["Allow", "Deny"]);
    expect(names(more)).toEqual(["Cancel request", "Allow all edits this session"]);
    expect(more[1]?.leadsTo).toBe("Wide.");
  });

  it("shows every answer when the provider has no plain yes and no", () => {
    const { main, more } = permissionChoices({
      options: [
        { decision: "cancel", label: "Cancel" },
        { decision: "acceptForSession", label: "Allow for this session" },
      ],
    });
    expect(names(main)).toEqual(["Cancel request", "Allow for this session"]);
    expect(more).toEqual([]);
  });
});

it("reads the answers back in the words the user saw", () => {
  const question = (id: string) => ({
    id,
    header: "",
    question: "Which one?",
    multiSelect: false,
    options: [{ label: "Blue", value: "b", description: "" }],
  });
  expect(
    answerText([question("1"), question("2"), question("3")], {
      "1": "b",
      "2": "Something else",
      "3": SKIPPED_ANSWER,
    }),
  ).toBe("Blue, Something else, Skipped");
});
