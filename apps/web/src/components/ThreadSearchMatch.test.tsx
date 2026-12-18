import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { ThreadSearchMatchExcerpt } from "./ThreadSearchMatch";

const line = (snippet: string) => ({ source: "user" as const, snippet });

describe("ThreadSearchMatchExcerpt", () => {
  const base = { ...line("first skill"), query: "skill", secondMatch: line("second skill") };

  it("shows a third snippet and counts only the rest", () => {
    const html = renderToStaticMarkup(
      <ThreadSearchMatchExcerpt
        match={{ ...base, thirdMatch: line("third skill"), matchCount: 5 }}
      />,
    );
    expect(html).toContain("third ");
    expect(html).toContain("+2 more matches");
  });

  it("leaves the third line out when the chat has only two matches", () => {
    const html = renderToStaticMarkup(
      <ThreadSearchMatchExcerpt match={{ ...base, matchCount: 2 }} />,
    );
    expect(html).not.toContain("third");
    expect(html).not.toContain("more match");
  });
});
