import * as Effect from "effect/Effect";

import type { ProcessRunner } from "../processRunner.ts";

const STALE_MINUTES = 15;
export const HEARTBEAT_TASK = "Leonidas Duty heartbeat";
/** The installed app's Windows ID. Windows drops a toast from an ID it does not know. */
const APP_USER_MODEL_ID = "com.t3tools.t3code";

/**
 * What the Windows task runs: a toast when the runner's last tick is missing or 15 minutes old.
 * It reads the file again after 90 seconds, so a PC that just woke gives the runner time to tick.
 * The `.alerted` file holds the tick it warned about, so one stop gives one toast.
 */
export function heartbeatWatchScript(heartbeatFile: string): string {
  return [
    `$f = '${heartbeatFile.replaceAll("'", "''")}'`,
    `$read = { if (Test-Path -LiteralPath $f) { "$(Get-Content -Raw -LiteralPath $f)".Trim() } else { '' } }`,
    "$tick = & $read",
    "$at = [datetime]::MinValue",
    `if ([datetime]::TryParse($tick, [ref]$at) -and ([datetime]::UtcNow - $at.ToUniversalTime()).TotalMinutes -le ${STALE_MINUTES}) { exit 0 }`,
    `$mark = "$f.alerted"`,
    `if ((Test-Path -LiteralPath $mark) -and "$(Get-Content -Raw -LiteralPath $mark)".Trim() -eq "at:$tick") { exit 0 }`,
    "Start-Sleep -Seconds 90",
    "if ((& $read) -ne $tick) { exit 0 }",
    "[void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]",
    "$x = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent('ToastText02')",
    "$text = $x.GetElementsByTagName('text')",
    "[void]$text.Item(0).AppendChild($x.CreateTextNode('Duties stopped'))",
    `[void]$text.Item(1).AppendChild($x.CreateTextNode('Leonidas has not checked the board for ${STALE_MINUTES} minutes. Open Leonidas to start Duties again.'))`,
    `[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('${APP_USER_MODEL_ID}').Show([Windows.UI.Notifications.ToastNotification]::new($x))`,
    `Set-Content -LiteralPath $mark -Value "at:$tick"`,
  ].join("\n");
}

const encoded = (script: string) => Buffer.from(script, "utf16le").toString("base64");

/** The script is stored inside the task, so it points at no app or worktree file that can go away. */
export function heartbeatTaskScript(heartbeatFile: string, wanted: boolean): string {
  if (!wanted) {
    return `Get-ScheduledTask -TaskName '${HEARTBEAT_TASK}' -ErrorAction SilentlyContinue | Unregister-ScheduledTask -Confirm:$false`;
  }
  return [
    "$ErrorActionPreference = 'Stop'",
    `$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument '--headless powershell.exe -NoProfile -EncodedCommand ${encoded(heartbeatWatchScript(heartbeatFile))}'`,
    "$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 5)",
    "$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 4)",
    `Register-ScheduledTask -TaskName '${HEARTBEAT_TASK}' -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null`,
  ].join("\n");
}

/** Adds or removes the Windows task. A refusal is logged: Duties still run without the alarm. */
export const syncHeartbeatTask = (
  runner: ProcessRunner["Service"],
  heartbeatFile: string,
  wanted: boolean,
) =>
  runner
    .run({
      command: "powershell.exe",
      args: [
        "-NoProfile",
        "-NonInteractive",
        "-EncodedCommand",
        encoded(heartbeatTaskScript(heartbeatFile, wanted)),
      ],
      timeout: "30 seconds",
      outputMode: "truncate",
    })
    .pipe(
      Effect.flatMap((out) =>
        out.code === 0
          ? Effect.void
          : Effect.logWarning("duty heartbeat task not updated", { stderr: out.stderr }),
      ),
      Effect.catchCause((cause) => Effect.logWarning("duty heartbeat task not updated", { cause })),
    );
