// @vitest-environment jsdom
import { act, useRef, type RefObject } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";
import type { CodexArtifactTemplate } from "@t3tools/shared/codexArtifactTemplates";
import type { ChatComposerHandle } from "./ChatComposer";
import { useComposerOutputActions } from "./useComposerOutputActions";

function fakeComposer(value: string, expandedCursor: number) {
  return {
    readSnapshot: () => ({ value, cursor: expandedCursor, expandedCursor, contextIds: [] }),
    insertTextAtCursor: vi.fn(() => true),
    insertTextAtEnd: vi.fn(() => true),
  };
}

async function runOutputAction(
  composer: ReturnType<typeof fakeComposer>,
  invoke: (actions: ReturnType<typeof useComposerOutputActions>) => void,
  scheduleFocus: () => void = () => {},
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  let actions: ReturnType<typeof useComposerOutputActions> | undefined;
  function Probe() {
    const ref = useRef(composer as unknown as ChatComposerHandle);
    actions = useComposerOutputActions(ref as RefObject<ChatComposerHandle | null>, scheduleFocus);
    return null;
  }
  try {
    await act(() => root.render(<Probe />));
    invoke(actions!);
  } finally {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  }
}

it("fills a Dock reply at the caret when the draft has one", async () => {
  const composer = fakeComposer("Ship it after the tests", 8);
  await runOutputAction(composer, (actions) => actions.fillDockReply("Option A: Keep it"));
  expect(composer.insertTextAtCursor).toHaveBeenCalledWith("Option A: Keep it", {
    ensureLeadingBoundary: true,
  });
  expect(composer.insertTextAtEnd).not.toHaveBeenCalled();
});

it("fills at the end when a draft has no caret yet", async () => {
  const composer = fakeComposer("Ship it", 0);
  await runOutputAction(composer, (actions) => actions.fillDockReply("Option B: Stop"));
  expect(composer.insertTextAtEnd).toHaveBeenCalledWith("Option B: Stop", {
    ensureLeadingBoundary: true,
  });
  expect(composer.insertTextAtCursor).not.toHaveBeenCalled();
});

it("appends an artifact template using readSnapshot without getSendContext", async () => {
  const composer = fakeComposer("Existing draft", 14);
  const onFocus = vi.fn();
  const template: CodexArtifactTemplate = {
    artifactKind: "document",
    displayName: "Spec",
    skillDirectory: "/skills/doc",
    skillName: "doc",
  };
  await runOutputAction(composer, (actions) => actions.useArtifactTemplate(template), onFocus);
  expect(composer.insertTextAtEnd).toHaveBeenCalledWith(expect.stringContaining("$doc"), {
    ensureLeadingBoundary: true,
  });
  expect(onFocus).toHaveBeenCalledTimes(1);
});
