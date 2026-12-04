import { threadPullRequestSearchTerms } from "./threadPullRequests.ts";

/** The text a chat is searched on. The web sidebar, the web palette and mobile all match against it. */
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
