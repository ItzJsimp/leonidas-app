import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";

import { useThreadShell } from "../../state/entities";
import { helperModelLine } from "./HelperModel.logic";

/** The model and effort of a helper's chat, after its name in the tray row. It reads one chat only. */
export function HelperModel(props: {
  readonly environmentId: EnvironmentId;
  readonly childThreadId: ThreadId;
}) {
  const shell = useThreadShell(scopeThreadRef(props.environmentId, props.childThreadId));
  if (shell === null) return null;
  return (
    <span className="ml-2 text-muted-foreground">{helperModelLine(shell.modelSelection)}</span>
  );
}
