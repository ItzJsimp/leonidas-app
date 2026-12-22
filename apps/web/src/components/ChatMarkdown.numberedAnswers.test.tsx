import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import ChatMarkdown from "./ChatMarkdown";

const olTags = (text: string) =>
  renderToStaticMarkup(<ChatMarkdown text={text} cwd={undefined} />).match(/<ol[^>]*>/g) ?? [];

describe("ChatMarkdown numbered answers", () => {
  it("keeps a number that is the whole answer as a number", () => {
    const [, nested] = olTags("3. Token bucket.\n4. 45.\n5. Tobias.");
    expect(nested).toContain('start="45"');
    expect(nested).toContain("list-style-type:decimal");
  });

  it("leaves a real sub-list to the stylesheet", () => {
    const [, nested] = olTags("1. First\n   1. Sub item\n2. Second");
    expect(nested).toBeDefined();
    expect(nested).not.toContain("list-style-type");
  });
});
