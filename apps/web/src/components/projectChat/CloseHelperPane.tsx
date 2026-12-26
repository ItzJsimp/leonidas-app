import type { ScopedThreadRef } from "@t3tools/contracts";
import { XIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { useSplitPane } from "../split/splitPaneContext";
import { useSplitActions } from "../split/useSplitActions";
import { useIsProjectChat } from "./useProjectChat";

/** Closes a helper that is open beside its Project chat. Nothing shows in the ordinary view. */
export function CloseHelperPane(props: { readonly projectChatRef: ScopedThreadRef }) {
  const { leafId } = useSplitPane();
  const { closePane } = useSplitActions();
  const inProjectChat = useIsProjectChat(props.projectChatRef);
  if (leafId === null || !inProjectChat) return null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label="Close helper"
            className="shrink-0 [-webkit-app-region:no-drag]"
            onClick={() => closePane(leafId)}
          />
        }
      >
        <XIcon className="size-4" />
      </TooltipTrigger>
      <TooltipPopup side="bottom">Close helper</TooltipPopup>
    </Tooltip>
  );
}
