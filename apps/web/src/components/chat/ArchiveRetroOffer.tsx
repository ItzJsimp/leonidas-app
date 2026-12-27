import { XIcon } from "lucide-react";
import { answerArchiveRetro, useArchiveRetroOfferOpen } from "~/lib/archiveRetroOffer";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";

/** Asks before an archive on a chat with a warm cache. Closing the card cancels the archive. */
export function ArchiveRetroOffer() {
  const open = useArchiveRetroOfferOpen();
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => (next ? undefined : answerArchiveRetro("cancel"))}
    >
      <AlertDialogPopup>
        <AlertDialogClose
          aria-label="Close"
          className="absolute end-2 top-2"
          render={<Button size="icon" variant="ghost" />}
        >
          <XIcon />
        </AlertDialogClose>
        <AlertDialogHeader>
          <AlertDialogTitle>Run a retro first?</AlertDialogTitle>
          <AlertDialogDescription>
            This chat is still warm, so a retro is cheap now.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" onClick={() => answerArchiveRetro("skip")}>
            Archive now
          </Button>
          <Button autoFocus onClick={() => answerArchiveRetro("run")}>
            Run retro
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
