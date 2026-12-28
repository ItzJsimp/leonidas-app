# Activity log

On web and desktop, consecutive tool calls appear as an expandable summary. Open it to inspect
commands, tool inputs, status, and exit codes. Expand a tool call to see its output. A running
command's output updates live, and long output shows only its most recent part. Use **Open diff** on
a file change to review its contents.

Leonidas Orchestrator summaries describe the actions taken, such as **Ran 2 commands and sent messages
to 3 chats**. Repeated messages to the same destinations show both counts: **Sent 5 messages to
2 chats**. Chat creation counts the chats returned by the tool, including batches.

Groups with many kinds of activity show up to two specific action categories and a count of the
remaining actions. Commands, file changes, and orchestration changes take priority over reads and
status checks. Expand the group for the full list.

Failed calls do not count as successful messages or creations. Waiting on a chat does not mean
it finished, and an interrupt or cancellation request does not mean the chat stopped. When tool
details are unavailable, summaries use a broader description instead of guessing how many chats
were affected.

## Choose which tool calls show

**Settings > Chats > Show tool calls** sets which commands, file edits, searches and other tool
calls stay in the chat. **All** is the default. **Only failed** shows a call while it runs and keeps
it only when it fails. **None** hides every call. Questions, errors from the AI and visuals always
show. Search in the chat shows every call while it is open.
