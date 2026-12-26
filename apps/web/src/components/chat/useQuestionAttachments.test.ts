import { EnvironmentId, PROVIDER_SEND_TURN_MAX_ATTACHMENTS, ThreadId } from "@t3tools/contracts";
import { beforeEach, expect, it, vi } from "vite-plus/test";

import { useComposerDraftStore } from "../../composerDraftStore";
import {
  clearQuestionAttachmentDraft,
  questionAttachmentDraftId,
  useQuestionAttachmentPreparation,
} from "../../questionAttachments";
import { addQuestionAttachments } from "./useQuestionAttachments";

const prepare = vi.hoisted(() => vi.fn());
vi.mock("../../lib/imageCompression", async (original) => ({
  ...(await original<typeof import("../../lib/imageCompression")>()),
  prepareImageForAttachment: prepare,
}));
const upload = vi.hoisted(() => vi.fn());
vi.mock("../../lib/attachmentUploadQueue", () => ({
  releaseDraftAttachments: vi.fn(),
  startAttachmentUpload: upload,
}));

const environmentId = EnvironmentId.make("e");
const draftId = (question: string) =>
  questionAttachmentDraftId(environmentId, ThreadId.make("t"), "request", question);
const target = draftId("one");
const other = draftId("two");
const file = (name: string, type: string, body = "x") => new File([body], name, { type });
const add = (files: File[], maxFileBytes = 100) =>
  addQuestionAttachments({
    environmentId,
    target,
    requestTargets: [target, other],
    files,
    maxFileBytes,
  });
const names = (id = target) => {
  const draft = useComposerDraftStore.getState().getComposerDraft(id);
  return [...(draft?.images ?? []), ...(draft?.files ?? [])].map((entry) => entry.name);
};

beforeEach(() => {
  useComposerDraftStore.setState({ draftsByThreadKey: {}, draftThreadsByThreadKey: {} });
  useQuestionAttachmentPreparation.setState({ counts: {} });
  upload.mockClear();
  prepare.mockImplementation(async (image: File) => ({ ok: true, file: image }));
});

it("puts pictures and files on their own question", async () => {
  expect(await add([file("a.png", "image/png"), file("b.pdf", "application/pdf")])).toBeNull();
  expect(names()).toEqual(["a.png", "b.pdf"]);
  // At once, so the user can go to the next question while they upload.
  expect(upload.mock.calls.map(([input]) => input.image.name)).toEqual(["b.pdf", "a.png"]);
  expect(names(other)).toEqual([]);
});

it("says why a file was refused and keeps the good ones", async () => {
  expect(await add([file("empty.txt", "text/plain", ""), file("ok.txt", "text/plain")])).toContain(
    "empty.txt",
  );
  expect(await add([file("big.txt", "text/plain", "x".repeat(200))])).toContain("big.txt");
  prepare.mockResolvedValueOnce({ ok: false, reason: "unreadable" });
  expect(await add([file("broken.png", "image/png")])).toContain("could not be read");
  expect(names()).toEqual(["ok.txt"]);
});

it("shares one limit between the questions of a card", async () => {
  const many = Array.from({ length: PROVIDER_SEND_TURN_MAX_ATTACHMENTS + 1 }, (_, index) =>
    file(`${index}.txt`, "text/plain", `body ${index}`),
  );
  expect(await add(many)).toContain("up to");
  expect(names()).toHaveLength(PROVIDER_SEND_TURN_MAX_ATTACHMENTS);
});

it("drops a picture when the question closed while it was read", async () => {
  let finish: (result: unknown) => void = () => {};
  prepare.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  const image = file("late.png", "image/png");
  const adding = add([image]);
  clearQuestionAttachmentDraft(target);
  finish({ ok: true, file: image });
  expect(await adding).toBeNull();
  expect(names()).toEqual([]);
});
