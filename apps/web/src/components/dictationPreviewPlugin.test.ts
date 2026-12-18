import { EditorState, TextSelection } from "@tiptap/pm/state";
import { Schema } from "@tiptap/pm/model";
import { describe, expect, it } from "vite-plus/test";
import { createDictationPreviewPlugin, dictationPreviewKey } from "./dictationPreviewPlugin";

const schema = new Schema({
  nodes: {
    doc: { content: "paragraph+" },
    paragraph: { content: "text*" },
    text: { inline: true },
  },
});

function createState(text: string, cursor?: number) {
  const doc = schema.node("doc", null, [
    schema.node("paragraph", null, text ? [schema.text(text)] : []),
  ]);
  const pos = cursor ?? doc.content.size - 1;
  return EditorState.create({
    doc,
    selection: TextSelection.create(doc, pos),
    plugins: [createDictationPreviewPlugin()],
  });
}

describe("dictationPreviewPlugin", () => {
  it("anchors preview at caret without mutating document text", () => {
    let state = createState("Hello world", 6);
    state = state.apply(
      state.tr.setMeta(dictationPreviewKey, { text: "live words", active: true }),
    );
    const pluginState = dictationPreviewKey.getState(state);
    expect(pluginState).toEqual({ text: "live words", active: true, anchor: 6 });
    expect(state.doc.textContent).toBe("Hello world");
  });

  it("remaps anchor across edits before the caret and clears when inactive", () => {
    let state = createState("Hello", 6);
    state = state.apply(state.tr.setMeta(dictationPreviewKey, { text: "streaming", active: true }));
    // Insert 4 chars at start of paragraph
    state = state.apply(state.tr.insertText("Hey ", 1));
    expect(dictationPreviewKey.getState(state)?.anchor).toBe(10);

    state = state.apply(state.tr.setMeta(dictationPreviewKey, { text: "", active: false }));
    expect(dictationPreviewKey.getState(state)).toEqual({
      text: "",
      active: false,
      anchor: null,
    });
  });
});
