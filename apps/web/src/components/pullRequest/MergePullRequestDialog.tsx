import type { PullRequestDetail, PullRequestMergeMethod } from "@t3tools/contracts";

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

const METHOD_LABEL: Record<PullRequestMergeMethod, string> = {
  merge: "Merge",
  squash: "Squash and merge",
  rebase: "Rebase and merge",
};

/** The last check before a merge: which change goes where. */
export function MergePullRequestDialog(props: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly pullRequest: Pick<PullRequestDetail, "number" | "title" | "baseBranch">;
  readonly method: PullRequestMergeMethod;
  readonly disabled: boolean;
  readonly onMerge: () => void;
}) {
  const { pullRequest } = props;
  return (
    <AlertDialog open={props.open} onOpenChange={props.onOpenChange}>
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">
            Merge #{pullRequest.number} into {pullRequest.baseBranch}?
          </AlertDialogTitle>
          <AlertDialogDescription className="break-words">
            {pullRequest.title}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="outline" size="sm" />}>
            Cancel
          </AlertDialogClose>
          <Button
            size="sm"
            disabled={props.disabled}
            onClick={() => {
              props.onOpenChange(false);
              props.onMerge();
            }}
          >
            {METHOD_LABEL[props.method]}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
