export const STALE_MINUTES = 15;
export const HEARTBEAT_TASK = "Leonidas Duty heartbeat";

/** Q2: true when the runner's last tick is missing or older than 15 minutes. */
export function isStale(lastTick: string | null, now: Date, maxMinutes = STALE_MINUTES): boolean {
  if (lastTick === null) return true;
  const at = Date.parse(lastTick);
  return Number.isNaN(at) || now.getTime() - at > maxMinutes * 60_000;
}

/**
 * The Windows task definition (the windowsTasks.ts pattern): every 5 minutes it reads the runner's
 * heartbeat file and shows a toast when it is stale. Returned as text and registered only by an
 * installed app, never from a worktree.
 */
export function heartbeatTaskScript(heartbeatFile: string): string {
  const file = heartbeatFile.replace(/'/g, "''");
  return [
    `$f = '${file}'`,
    `$t = if (Test-Path -LiteralPath $f) { (Get-Content -Raw -LiteralPath $f).Trim() } else { '' }`,
    `$old = (-not $t) -or (([datetime]::UtcNow - [datetime]::Parse($t).ToUniversalTime()).TotalMinutes -gt ${STALE_MINUTES})`,
    `if ($old) { [void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]; $x = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent('ToastText02'); $x.GetElementsByTagName('text')[0].AppendChild($x.CreateTextNode('Duties stopped')) | Out-Null; $x.GetElementsByTagName('text')[1].AppendChild($x.CreateTextNode('Leonidas has not checked the board for 15 minutes.')) | Out-Null; [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Leonidas').Show([Windows.UI.Notifications.ToastNotification]::new($x)) }`,
  ].join("\n");
}
