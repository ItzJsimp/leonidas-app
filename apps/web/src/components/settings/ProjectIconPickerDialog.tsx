import type { ProjectIconOverride } from "@t3tools/contracts";

import { Dialog, DialogDescription, DialogHeader, DialogPopup, DialogTitle } from "../ui/dialog";
import { ProjectIconPicker } from "./ProjectIconPicker";

export function ProjectIconPickerDialog(props: {
  readonly current: ProjectIconOverride | null;
  readonly projectName: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSelect: (icon: ProjectIconOverride) => void;
}) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPopup className="w-full sm:w-[32rem]">
        <DialogHeader>
          <DialogTitle>Choose project icon</DialogTitle>
          <DialogDescription>Choose an icon, emoji, or monogram.</DialogDescription>
        </DialogHeader>
        <ProjectIconPicker
          current={props.current}
          projectName={props.projectName}
          onClose={() => props.onOpenChange(false)}
          onSelect={props.onSelect}
        />
      </DialogPopup>
    </Dialog>
  );
}
