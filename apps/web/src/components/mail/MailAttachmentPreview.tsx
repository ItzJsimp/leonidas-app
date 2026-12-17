import { DownloadIcon } from "lucide-react";
import type { ReactElement } from "react";

import { BrowserDocumentFrame } from "~/components/files/BrowserDocumentFrame";
import { PreviewImage } from "~/components/files/PreviewImage";
import { Button } from "~/components/ui/button";
import { Dialog, DialogPopup, DialogTitle } from "~/components/ui/dialog";

import { download } from "./MailMessageMenu";

export interface OpenAttachment {
  readonly name: string;
  readonly kind: "image" | "pdf";
  readonly blob: Blob;
  /** An object URL for `blob`. The caller revokes it on close. */
  readonly url: string;
}

/** A PDF or picture from a mail, shown in the app with the house viewers. */
export function MailAttachmentPreview(props: {
  readonly file: OpenAttachment | null;
  readonly onClose: () => void;
}): ReactElement {
  const { file } = props;
  return (
    <Dialog open={file !== null} onOpenChange={(open) => (open ? undefined : props.onClose())}>
      <DialogPopup className="h-[92dvh] w-[96vw] max-w-5xl">
        {file ? (
          <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
            <div className="flex items-center gap-2 pe-10">
              <DialogTitle className="min-w-0 flex-1">
                <span className="block truncate">{file.name}</span>
              </DialogTitle>
              <Button
                variant="outline"
                className="max-md:h-11"
                onClick={() => download(file.blob, file.name)}
              >
                <DownloadIcon aria-hidden /> Download
              </Button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border">
              {file.kind === "pdf" ? (
                <BrowserDocumentFrame src={file.url} title={file.name} pdf />
              ) : (
                <PreviewImage src={file.url} name={file.name} mimeType={file.blob.type} />
              )}
            </div>
          </div>
        ) : null}
      </DialogPopup>
    </Dialog>
  );
}
