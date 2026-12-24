import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, LocalModelsAdvice } from "@t3tools/contracts";
import { useState } from "react";

import { formatBytes } from "../../lib/formatBytes";
import { localModelsAdvice } from "~/state/localModels";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { SettingsRow } from "./settingsLayout";

function AdviceList({ advice }: { advice: LocalModelsAdvice }) {
  if (!advice.supported) {
    return (
      <p className="text-sm text-muted-foreground">
        This check works on Windows only. Your system is not supported yet.
      </p>
    );
  }
  if (advice.items.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No program holds a large share of memory. Your PC is ready for a model.
      </p>
    );
  }
  return (
    <ul className="grid gap-1.5">
      {advice.items.map((item) => (
        <li key={`${item.kind}-${item.name}`} className="text-sm">
          <span className="font-medium">{item.name}</span>
          {item.processes > 1 ? (
            <span className="text-muted-foreground"> ({item.processes} processes)</span>
          ) : null}
          <span className="tabular-nums text-muted-foreground">
            {" "}
            · {formatBytes(item.memoryBytes)} {item.kind === "vram" ? "video memory" : "memory"}
          </span>
          {item.hint !== null ? (
            <div className="text-2xs text-muted-foreground">{item.hint}</div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/**
 * Read-only PC advisor. It lists the programs that hold the most memory and gives plain hints.
 * It reads once per click: no polling, and it never stops a program.
 */
export function PcAdvisorCard({ environmentId }: { environmentId: EnvironmentId }) {
  const run = useAtomCommand(localModelsAdvice, { reportFailure: false });
  const [advice, setAdvice] = useState<LocalModelsAdvice | null>(null);
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);

  const check = async () => {
    setChecking(true);
    setFailed(false);
    const result = await run({ environmentId, input: {} });
    setChecking(false);
    if (result._tag === "Failure") {
      void squashAtomCommandFailure(result);
      setFailed(true);
      return;
    }
    setAdvice(result.value);
  };

  return (
    <SettingsRow
      title="PC advisor"
      description={
        advice === null && !failed
          ? "Shows which programs use your video and system memory."
          : undefined
      }
      control={
        <Tooltip>
          <TooltipTrigger
            render={
              <Button size="xs" variant="outline" disabled={checking} onClick={() => void check()}>
                {checking ? <Spinner size="sm" /> : null}
                {checking ? "Checking" : advice === null ? "Check my PC" : "Check again"}
              </Button>
            }
          />
          <TooltipPopup side="top">
            List the programs that hold the most memory. It only reads. It never stops a program.
          </TooltipPopup>
        </Tooltip>
      }
    >
      {failed ? (
        <p className="pb-2 text-sm text-destructive-foreground">
          The check failed. Try again in a moment.
        </p>
      ) : advice === null ? null : (
        <div className="pt-1 pb-2">
          <AdviceList advice={advice} />
        </div>
      )}
    </SettingsRow>
  );
}
