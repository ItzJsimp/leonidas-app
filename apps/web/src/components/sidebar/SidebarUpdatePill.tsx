import { TriangleAlertIcon } from "lucide-react";

import { isElectron } from "../../env";
import { useDesktopUpdateState } from "../../state/desktopUpdate";
import {
  getArm64IntelBuildWarningDescription,
  shouldShowArm64IntelBuildWarning,
} from "../desktopUpdate.logic";
import { Alert, AlertDescription, AlertTitle } from "../ui/alert";
import { UpdateAllPill } from "./UpdateAllPill";
import { UpdateReadyPill } from "./UpdateReadyPill";

export function SidebarUpdateArchitectureWarning() {
  return isElectron ? <SidebarUpdateArchitectureWarningContent /> : null;
}

function SidebarUpdateArchitectureWarningContent() {
  const state = useDesktopUpdateState();
  const visible = shouldShowArm64IntelBuildWarning(state);
  const description = state && visible ? getArm64IntelBuildWarningDescription(state) : null;

  if (!visible || !description) return null;

  return (
    <Alert variant="warning">
      <TriangleAlertIcon />
      <AlertTitle>Intel version on Apple Silicon</AlertTitle>
      <AlertDescription>{description}</AlertDescription>
    </Alert>
  );
}

/**
 * The two update pills under the rail: "Update ready" for this desktop app (UpdateReadyPill),
 * and "Update all" for other computers and AI tools (UpdateAllPill), in the browser too.
 */
export function SidebarUpdatePill({
  className,
  expanded,
}: {
  readonly className?: string | undefined;
  readonly expanded?: boolean | undefined;
} = {}) {
  return (
    <>
      {isElectron ? <UpdateReadyPill className={className} expanded={expanded ?? true} /> : null}
      <UpdateAllPill />
    </>
  );
}
