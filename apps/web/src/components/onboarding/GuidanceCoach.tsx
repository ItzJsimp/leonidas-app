import { useEffect, useState } from "react";

import { OPEN_GUIDE_EVENT } from "./guideEvents";
import { useAiLevelServerSync } from "../../onboarding/aiLevelSync";
import { EnvironmentId } from "@t3tools/contracts";
import { useLocation, useParams } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { useGuidanceProfile } from "../../onboarding/useGuidanceProfile";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { AIOS_FOLDER_STORAGE_KEY, DEFAULT_AIOS_FOLDER } from "../../onboarding/leonidasSetup.logic";
import {
  AI_LEVELS,
  decodeAiLevel,
  dueWeeklyCheck,
  completeWeeklyCheck,
  guidanceDay,
  resetGuidance,
  WEEKLY_QUESTIONS,
} from "../../onboarding/guidance.logic";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogPanel,
} from "../ui/dialog";
import { PRIMER_CARDS } from "../../onboarding/primer.logic";
import { Radio, RadioGroup } from "../ui/radio-group";
import { useHoldTips } from "../../teach/tipHold";

function useGuidanceClock(active: boolean) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!active) return;
    const update = () => setNow(new Date());
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const timer = setTimeout(update, Math.max(1, nextMidnight.getTime() - Date.now()));
    window.addEventListener("focus", update);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", update);
    };
  }, [active, now]);
  return now;
}

export function GuidanceCoach() {
  const params = useParams({ strict: false });
  const primary = usePrimaryEnvironmentId();
  const pathname = useLocation({ select: (location) => location.pathname });
  const [folder] = useLocalStorage(AIOS_FOLDER_STORAGE_KEY, DEFAULT_AIOS_FOLDER, Schema.String);
  const environmentId = params.environmentId ? EnvironmentId.make(params.environmentId) : primary;
  if (!environmentId || pathname === "/welcome") return null;
  return (
    <ConnectedGuidanceCoach key={`${environmentId}:${folder}`} environmentId={environmentId} />
  );
}

function ConnectedGuidanceCoach({ environmentId }: { environmentId: EnvironmentId }) {
  const [profile, setProfile] = useGuidanceProfile(environmentId);
  useAiLevelServerSync(environmentId, profile, setProfile);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_GUIDE_EVENT, show);
    return () => window.removeEventListener(OPEN_GUIDE_EVENT, show);
  }, []);
  useHoldTips(open);
  const [confirmReset, setConfirmReset] = useState(false);
  const [answers, setAnswers] = useState<number[]>([]);
  const now = useGuidanceClock(profile?.active === true && !profile.paused);
  if (!profile) return null;
  const day = guidanceDay(profile, now);
  const week = dueWeeklyCheck(profile, now);
  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>Your guide</DialogTitle>
            <DialogDescription>
              This guide uses no AI credits. Your progress stays in this browser profile for this
              computer and AIOS folder.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="space-y-5">
              <fieldset className="space-y-3">
                <legend className="text-sm font-medium">AI experience</legend>
                <RadioGroup
                  value={profile.level}
                  onValueChange={(value) =>
                    setProfile({
                      ...profile,
                      level: decodeAiLevel(value),
                    })
                  }
                >
                  {AI_LEVELS.map((level) => (
                    <label key={level.id} className="flex min-h-8 items-start gap-3 text-sm">
                      <Radio value={level.id} />
                      <span>
                        <span className="block font-medium">{level.label}</span>
                        <span className="text-muted-foreground">{level.description}</span>
                      </span>
                    </label>
                  ))}
                </RadioGroup>
              </fieldset>
              <details className="text-sm">
                <summary className="cursor-pointer font-medium">
                  Basics: models, effort, skills
                </summary>
                <div className="mt-2 space-y-3">
                  {PRIMER_CARDS.map((card) => (
                    <section key={card.id}>
                      <h3 className="font-medium">{card.title}</h3>
                      <p className="text-muted-foreground">{card.body}</p>
                    </section>
                  ))}
                </div>
              </details>
              {!profile.active && (
                <p className="text-sm">
                  Your guide starts after the file tour and your first useful result.
                </p>
              )}
              {profile.active && profile.paused && (
                <p role="status" className="text-sm">
                  Guidance is paused.
                </p>
              )}
              {week !== null && (
                <section className="space-y-4">
                  <h2 className="text-sm font-medium">Week {week}: five questions</h2>
                  {WEEKLY_QUESTIONS.map((question, index) => (
                    <fieldset key={question.question} className="space-y-2 text-sm">
                      <legend>{question.question}</legend>
                      <RadioGroup
                        value={answers[index] === undefined ? "" : String(answers[index])}
                        onValueChange={(value) =>
                          setAnswers((current) => {
                            const next = [...current];
                            next[index] = Number(value);
                            return next;
                          })
                        }
                      >
                        {question.options.map((option, choice) => (
                          <label key={option} className="flex min-h-8 items-start gap-2 py-1">
                            <Radio value={String(choice)} />
                            <span>{option}</span>
                          </label>
                        ))}
                      </RadioGroup>
                    </fieldset>
                  ))}
                  <Button
                    type="button"
                    disabled={WEEKLY_QUESTIONS.some((_, index) => answers[index] === undefined)}
                    onClick={() => {
                      setProfile(completeWeeklyCheck(profile, answers, now));
                      setAnswers([]);
                    }}
                  >
                    Save weekly check
                  </Button>
                </section>
              )}
              {profile.weeklyResults.length > 0 && (
                <p className="text-sm">
                  Last weekly check: {profile.weeklyResults.at(-1)?.score} of 5 correct.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setProfile({ ...profile, paused: !profile.paused })}
                >
                  {profile.paused ? "Resume guidance" : "Pause guidance"}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setConfirmReset(true)}>
                  Reset progress
                </Button>
              </div>
              {confirmReset && (
                <section className="space-y-2 text-sm">
                  <p>
                    Reset your weekly checks for this AIOS? Your selected level and AIOS files stay
                    the same.
                  </p>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      onClick={() => {
                        setProfile({
                          ...resetGuidance(profile, new Date()),
                          active: profile.active,
                        });
                        setAnswers([]);
                        setConfirmReset(false);
                      }}
                    >
                      Reset this guide
                    </Button>
                    <Button type="button" variant="ghost" onClick={() => setConfirmReset(false)}>
                      Keep progress
                    </Button>
                  </div>
                </section>
              )}
            </div>
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    </>
  );
}
