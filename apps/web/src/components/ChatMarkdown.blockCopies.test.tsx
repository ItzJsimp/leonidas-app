import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

import { BlockCopyScope, blockCopyHash } from "./chat/blockCopies";
import ChatMarkdown from "./ChatMarkdown";

vi.mock("../state/blockCopies", () => ({
  threadBlockCopiesLive: () => "block-copies",
  recordThreadBlockCopy: {},
}));
vi.mock("../state/use-atom-command", () => ({ useAtomCommand: () => vi.fn() }));
vi.mock("../state/query", () => ({
  useEnvironmentQuery: (atom: unknown) => ({
    data:
      atom === "block-copies"
        ? [{ hash: blockCopyHash("Quoted prompt"), count: 2, lastCopiedAt: "2026-12-23T12:00:00Z" }]
        : null,
    error: null,
    refresh: vi.fn(),
  }),
}));

const threadRef = {
  environmentId: EnvironmentId.make("environment"),
  threadId: ThreadId.make("thread"),
};
const text = "```text\nCode prompt\n```\n\n> Quoted prompt";
const count = (html: string, needle: string) => html.split(needle).length - 1;
const render = () => renderToStaticMarkup(<ChatMarkdown text={text} cwd={undefined} />);

describe("ChatMarkdown block copies", () => {
  it("gives a reply's code block and quote a copy button, and marks the copied one", () => {
    const html = renderToStaticMarkup(
      <BlockCopyScope value={threadRef}>
        <ChatMarkdown text={text} cwd={undefined} />
      </BlockCopyScope>,
    );
    expect(count(html, 'aria-label="Copy code"')).toBe(1);
    expect(count(html, 'aria-label="Copy quote. Copied 2 times. Last:')).toBe(1);
    // The number lives in the hover card, not on the page.
    expect(html).not.toContain(">2<");
  });

  it("adds no quote button or count outside an agent reply", () => {
    const html = render();
    expect(count(html, 'aria-label="Copy quote"')).toBe(0);
    expect(count(html, "Copied 2 times")).toBe(0);
  });
});
