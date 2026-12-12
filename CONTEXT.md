# Leonidas app

Vocabulary for how Leonidas threads, provider sessions and prompt caches relate.

## Language

**Expired thread**:
A thread whose provider prompt cache has expired. The next message pays full price to reread the context. A thread with no reported cache lifetime is never expired.
_Avoid_: stale thread, cold thread, dead chat

**Cache filter**:
A sidebar choice of All, Cached or Expired that hides threads by whether their prompt cache has expired. It removes rows; a sort only reorders them.
_Avoid_: stale filter, cache sort

**Digest**:
A saved summary of a thread, updated in the background at no provider quota cost. Used to restart the provider session small.
_Avoid_: handoff, compact summary

**Keep-warm**:
A per-thread switch that sends cheap pings for a fixed time so the prompt cache does not expire.
_Avoid_: keep-alive, cache refresh

**Resume from digest**:
Restart the provider session of the same thread with the digest as context, instead of the full history.
_Avoid_: new thread, compact

**Notice**:
A row in the composer tray that may need action, such as a usage warning or a failed clone. A notice can be dismissed.
_Avoid_: pill, banner, toast

**Note**:
An information-only notice that needs no action now, such as the turn count, an expired cache or a branch change. Notes fold into one "N notes" chip.
_Avoid_: quiet notice, info banner

**Composer tray**:
The one rounded card joined to the top of the composer. It holds a header line of chips, then up to three rows (notices and activity), then an "N more" row. An approval or a question fills the tray alone.
_Avoid_: notice card, banner stack, drawer, shoulder tabs

**Last activity**:
The one time a sidebar row shows and sorts by: the later of the last agent activity and the last user message. The list order and the row label always use this same time.
_Avoid_: updated at, modified time

**Status lane**:
One group in the sidebar Status view. Four lanes: Needs attention (approval, input, failed, limit, or woke from snooze), Working, Finished (done and not yet seen), Earlier (seen).
_Avoid_: bucket, Running, Needs you, Ready to review, Recent

**Working shelf**:
The sidebar section that holds working chats above the groups. On by default. The Status view shows them in the Working lane instead, so the shelf hides there.
_Avoid_: running section, in-progress list

**Group by / Sort by**:
Group by splits the list into headed groups (None, Date, Status, Project, Account). Sort by orders chats inside a group or the whole list (Last activity, Created, Manual). Manual is a sort order, not a group.
_Avoid_: view mode, classic
