import type { ServerSettings } from "@t3tools/contracts/settings";
import type { OrchestrationV2ThreadShell } from "@t3tools/contracts";

/**
 * True for the project's one Project chat while the switch is on. Both fields are optional, so a
 * server without the feature reads as off.
 */
export function isProjectChat(
  settings: Pick<ServerSettings, "replyStyle"> & {
    readonly projectChatEnabled?: boolean | undefined;
  },
  thread:
    | (Pick<OrchestrationV2ThreadShell, "id"> & {
        readonly projectChat?: boolean | null | undefined;
      })
    | null
    | undefined,
): boolean {
  return settings.projectChatEnabled === true && thread?.projectChat === true;
}
