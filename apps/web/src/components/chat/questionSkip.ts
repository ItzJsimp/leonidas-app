/**
 * A message sent while questions wait skips them. The picks are dropped. Typed text and files are
 * kept: they move to Saved drafts once the question is closed, so a file never has two owners.
 */
export interface QuestionSkipPorts<Request, Content> {
  /** What the user typed and attached on the card. Null when there is nothing to keep. */
  readonly read: (request: Request) => Content | null;
  /** Why the files cannot move yet, for example an upload that still runs. */
  readonly blockReason: (content: Content) => string | null;
  readonly blocked: (reason: string) => void;
  /** Takes the files off the card. Closing a question deletes the uploads it still holds. */
  readonly takeFiles: (request: Request) => void;
  readonly restoreFiles: (request: Request, content: Content) => void;
  readonly skip: (request: Request) => Promise<boolean>;
  readonly save: (content: Content) => Promise<boolean>;
  /** The last resort when Saved drafts is full or blocked: back into the message box. */
  readonly keepInMessage: (content: Content) => void;
}

/** False stops the send. */
export async function skipQuestionsForMessage<Request, Content>(
  ports: QuestionSkipPorts<Request, Content>,
  requests: ReadonlyArray<Request>,
): Promise<boolean> {
  const cards = requests.map((request) => ({ request, content: ports.read(request) }));
  for (const { content } of cards) {
    const reason = content === null ? null : ports.blockReason(content);
    if (reason !== null) {
      ports.blocked(reason);
      return false;
    }
  }
  for (const { request, content } of cards) {
    ports.takeFiles(request);
    if (!(await ports.skip(request).catch(() => false))) {
      if (content !== null) ports.restoreFiles(request, content);
      return false;
    }
    if (content !== null && !(await ports.save(content).catch(() => false))) {
      ports.keepInMessage(content);
      return false;
    }
  }
  return true;
}
