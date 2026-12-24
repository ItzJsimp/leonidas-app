import { createRef } from "react";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../test/render";
import { ComposerPromptEditor, type ComposerPromptEditorHandle } from "./ComposerPromptEditor";

it("scrolls a long prompt inside the space the phone keyboard leaves", async () => {
  await page.viewport(390, 844);
  // viewportHeight.ts sets this while the keyboard is open. The page itself stays 844 px high.
  document.documentElement.style.setProperty("--app-height", "400px");
  try {
    const value = Array.from({ length: 40 }, (_, line) => `Line ${line + 1}`).join("\n");
    await using screen = await render(
      <ComposerPromptEditor
        editorRef={createRef<ComposerPromptEditorHandle>()}
        value={value}
        cursor={0}
        richTextEnabled
        contextRecords={new Map()}
        skills={[]}
        disabled={false}
        placeholder=""
        onChange={() => {}}
        onPaste={() => {}}
      />,
    );
    const editor = screen.container.querySelector<HTMLElement>(".tiptap")!;
    // The chat header and the composer rows around the text take 212 px of the 400.
    expect(editor.clientHeight).toBeLessThanOrEqual(188);
    editor.scrollTop = editor.scrollHeight;
    expect(editor.scrollTop).toBeGreaterThan(0);
    const box = editor.getBoundingClientRect();
    const lastLine = document.createRange();
    lastLine.selectNodeContents(editor.lastElementChild!);
    expect(lastLine.getBoundingClientRect().bottom).toBeLessThanOrEqual(box.bottom + 1);
  } finally {
    document.documentElement.style.removeProperty("--app-height");
  }
});
