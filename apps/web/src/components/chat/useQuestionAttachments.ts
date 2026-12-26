import {
  PROVIDER_SEND_TURN_MAX_ATTACHMENTS,
  PROVIDER_SEND_TURN_MAX_IMAGE_BYTES,
  type EnvironmentId,
} from "@t3tools/contracts";
import { fileAttachmentTooLargeMessage } from "@t3tools/client-runtime/state/attachments";
import { useEffect } from "react";

import {
  type ComposerFileAttachment,
  type ComposerImageAttachment,
  composerFileNeedsReattach,
  DraftId,
  useComposerDraftStore,
  useComposerThreadDraft,
} from "../../composerDraftStore";
import {
  releaseDraftAttachment,
  retryAttachmentUpload,
  startAttachmentUpload,
  useAttachmentUploadStore,
} from "../../lib/attachmentUploadQueue";
import { prepareImageForAttachment } from "../../lib/imageCompression";
import { randomUUID } from "../../lib/utils";
import {
  changeQuestionAttachmentPreparation,
  countQuestionAttachments,
  useQuestionAttachmentPreparation,
} from "../../questionAttachments";
import type { QuestionAttachmentControls } from "./ComposerPendingUserInputPanel";
import {
  classifyComposerAttachmentFile,
  normalizeComposerImageFileMimeType,
} from "./composerAttachmentFiles";

const NO_QUESTION = DraftId.make("no-question");

/** Puts files in a question's own draft. Returns the reason when one was refused. */
export async function addQuestionAttachments(input: {
  readonly environmentId: EnvironmentId;
  readonly target: DraftId;
  /** Drafts of every question in the request: they share one limit. */
  readonly requestTargets: ReadonlyArray<DraftId>;
  readonly files: ReadonlyArray<File>;
  readonly maxFileBytes: number;
}): Promise<string | null> {
  const { environmentId, target } = input;
  // Not left to the open card: the user can move to the next question before a picture is ready.
  const upload = (attachments: ReadonlyArray<ComposerImageAttachment | ComposerFileAttachment>) => {
    for (const image of attachments) {
      startAttachmentUpload({ environmentId, image, draftTarget: target });
    }
  };
  const store = useComposerDraftStore.getState();
  let free = PROVIDER_SEND_TURN_MAX_ATTACHMENTS - countQuestionAttachments(input.requestTargets);
  let error: string | null = null;
  const images: File[] = [];
  const files: ComposerFileAttachment[] = [];
  for (const file of input.files) {
    const kind = classifyComposerAttachmentFile(file);
    if (free <= 0) {
      error = `You can attach up to ${PROVIDER_SEND_TURN_MAX_ATTACHMENTS} files to one message.`;
      break;
    }
    if (kind === "unsupported-image") {
      error = `'${file.name}' is not a supported image type. Use a GIF, HEIC, HEIF, JPEG, PNG or WebP image.`;
      continue;
    }
    if (kind === "image") {
      images.push(normalizeComposerImageFileMimeType(file));
    } else if (file.size <= 0) {
      error = `'${file.name}' is empty or could not be read.`;
      continue;
    } else if (file.size > input.maxFileBytes) {
      error = fileAttachmentTooLargeMessage(file.name, input.maxFileBytes);
      continue;
    } else {
      files.push({
        type: "file",
        id: randomUUID(),
        name: file.name || "file",
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
        file,
      });
    }
    free -= 1;
  }
  if (files.length > 0) {
    const stored = new Set(store.addFiles(target, files, { appendReference: false }));
    upload(files.filter((file) => stored.has(file.id)));
  }
  if (images.length === 0) return error;

  changeQuestionAttachmentPreparation(target, images.length);
  try {
    const ready: ComposerImageAttachment[] = [];
    for (const file of images) {
      const prepared = await prepareImageForAttachment(file, PROVIDER_SEND_TURN_MAX_IMAGE_BYTES);
      if (!prepared.ok) {
        error =
          prepared.reason === "unreadable"
            ? `'${file.name}' could not be read as an image.`
            : `'${file.name}' is too large to attach, even after compression.`;
        continue;
      }
      ready.push({
        type: "image",
        id: randomUUID(),
        name: prepared.file.name || "image",
        mimeType: prepared.file.type,
        sizeBytes: prepared.file.size,
        previewUrl: URL.createObjectURL(prepared.file),
        file: prepared.file,
      });
    }
    // The question closed while the image was read: its draft is gone.
    if (!useQuestionAttachmentPreparation.getState().counts[target]) {
      for (const image of ready) URL.revokeObjectURL(image.previewUrl);
      return null;
    }
    if (ready.length > 0) {
      const stored = new Set(store.addImages(target, ready));
      upload(ready.filter((image) => stored.has(image.id)));
    }
  } finally {
    changeQuestionAttachmentPreparation(target, -images.length);
  }
  return error;
}

/** Files on the active question of the card, or undefined when they cannot be sent. */
export function useQuestionAttachments(input: {
  readonly environmentId: EnvironmentId;
  readonly target: DraftId | null;
  readonly requestTargets: ReadonlyArray<DraftId>;
  readonly maxFileBytes: number | null;
  readonly onError: (message: string) => void;
}): QuestionAttachmentControls | undefined {
  const { environmentId, target, requestTargets, maxFileBytes, onError } = input;
  const draft = useComposerThreadDraft(target ?? NO_QUESTION);
  const uploads = useAttachmentUploadStore((state) => state.uploadsByImageId);
  const attachments = target ? [...draft.images, ...draft.files] : [];
  const enabled = target !== null && maxFileBytes !== null;

  useEffect(() => {
    if (!enabled) return;
    for (const attachment of attachments) {
      if (attachment.type === "file" && composerFileNeedsReattach(attachment)) continue;
      startAttachmentUpload({ environmentId, image: attachment, draftTarget: target });
    }
  }, [attachments, enabled, environmentId, target]);

  if (target === null || maxFileBytes === null) return undefined;
  const find = (id: string) => attachments.find((attachment) => attachment.id === id);
  return {
    items: attachments.map((attachment) => {
      const upload = uploads[attachment.id];
      const status =
        upload?.status === "failed" ||
        (attachment.type === "file" && composerFileNeedsReattach(attachment))
          ? "failed"
          : upload?.status === "ready" && upload.environmentId === environmentId
            ? "ready"
            : "uploading";
      return { id: attachment.id, name: attachment.name, status };
    }),
    onAdd: (files) => {
      void addQuestionAttachments({
        environmentId,
        target,
        requestTargets,
        files,
        maxFileBytes,
      }).then((error) => {
        if (error) onError(error);
      });
    },
    onRemove: (id) => {
      const attachment = find(id);
      if (!attachment) return;
      releaseDraftAttachment(attachment);
      const store = useComposerDraftStore.getState();
      if (attachment.type === "image") store.removeImage(target, id);
      else store.removeFile(target, id);
    },
    onRetry: (id) => {
      const attachment = find(id);
      if (attachment)
        retryAttachmentUpload({ environmentId, image: attachment, draftTarget: target });
    },
  };
}
