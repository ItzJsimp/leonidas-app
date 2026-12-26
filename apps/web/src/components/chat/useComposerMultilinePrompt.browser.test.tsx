import { useState } from "react";
import { expect, it, vi } from "vite-plus/test";
import { act, render } from "../../../test/render";
import { useComposerMultilinePrompt } from "./useComposerMultilinePrompt";

function Harness() {
  const [body, setBody] = useState<HTMLDivElement | null>(null);
  const multiline = useComposerMultilinePrompt(body);
  return (
    <>
      <div ref={setBody} style={{ width: 300 }}>
        <div data-testid="composer-editor" style={{ lineHeight: "20px" }} />
      </div>
      <output>{String(multiline)}</output>
    </>
  );
}

it("measures typed text once per frame, not inside the key event", async () => {
  await render(<Harness />);
  const editor = document.querySelector<HTMLElement>('[data-testid="composer-editor"]')!;
  const output = document.querySelector("output")!;
  expect(output.textContent).toBe("false");

  const reads = vi.spyOn(Range.prototype, "getBoundingClientRect");
  await act(async () => {
    for (const line of ["one", "two", "three"]) {
      editor.append(line, document.createElement("br"));
      await Promise.resolve();
      expect(reads).not.toHaveBeenCalled();
    }
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
  expect(reads).toHaveBeenCalled();
  expect(output.textContent).toBe("true");
  reads.mockRestore();
});
