import { threadPullRequestSearchTerms } from "@t3tools/shared/threadPullRequests";

/** The text a chat is searched on. The sidebar and the command palette both match against it. */
export function threadSearchFields(
  thread: Parameters<typeof threadPullRequestSearchTerms>[0] & {
    readonly title: string;
    readonly id: string;
    readonly branch?: string | null;
  },
  projectTitle: string | undefined,
): string[] {
  return [
    thread.title,
    ...threadPullRequestSearchTerms(thread),
    projectTitle ?? "",
    thread.branch ?? "",
    thread.id,
  ].filter((field) => field.length > 0);
}
