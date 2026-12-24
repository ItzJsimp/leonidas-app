import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, LocalModelsTokenReport } from "@t3tools/contracts";
import { useState } from "react";

import { localModelsTokenReport } from "~/state/localModels";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { tokenReportLines } from "./localModels.logic";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { SettingsRow } from "./settingsLayout";

type Days = 7 | 30;

/**
 * Token report. It shows how much of your cloud use a local model could have taken. It reads
 * counts once per click, never message text, and nothing leaves this computer.
 */
export function TokenReportCard({ environmentId }: { environmentId: EnvironmentId }) {
  const run = useAtomCommand(localModelsTokenReport, { reportFailure: false });
  const [days, setDays] = useState<Days>(30);
  const [report, setReport] = useState<LocalModelsTokenReport | null>(null);
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);

  const check = async (period: Days) => {
    setDays(period);
    setChecking(true);
    setFailed(false);
    const result = await run({ environmentId, input: { days: period } });
    setChecking(false);
    if (result._tag === "Failure") {
      void squashAtomCommandFailure(result);
      setFailed(true);
      return;
    }
    setReport(result.value);
  };

  return (
    <SettingsRow
      title="Token report"
      description="Shows how many cloud tokens a local model could have taken. It reads counts, never your messages."
      control={
        <>
          <ToggleGroup
            aria-label="Period"
            disabled={checking}
            value={[String(days)]}
            onValueChange={([value]) => {
              if (value === "7" || value === "30") void check(value === "7" ? 7 : 30);
            }}
          >
            <Toggle value="7">7 days</Toggle>
            <Toggle value="30">30 days</Toggle>
          </ToggleGroup>
          <Button size="xs" variant="outline" disabled={checking} onClick={() => void check(days)}>
            {checking ? <Spinner size="sm" /> : null}
            {checking ? "Checking" : report === null ? "Check my usage" : "Check again"}
          </Button>
        </>
      }
    >
      {failed ? (
        <p className="pb-2 text-sm text-destructive-foreground">
          The report failed. Try again in a moment.
        </p>
      ) : report === null ? null : (
        <ul className="grid gap-1 pt-1 pb-2">
          {tokenReportLines(report).map((line) => (
            <li key={line} className="text-sm tabular-nums">
              {line}
            </li>
          ))}
        </ul>
      )}
    </SettingsRow>
  );
}
