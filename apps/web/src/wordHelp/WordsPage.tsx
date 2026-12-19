import { BookAIcon, CheckIcon } from "lucide-react";
import { useState } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { RailWindow, WindowEmpty } from "~/components/twoState/RailWindow";
import { cn } from "~/lib/utils";

import { wordById } from "./wordHelp.logic";
import { useWordHelpStore } from "./wordHelpStore";
import { nextQuizWord, quizChoices } from "./wordQuiz.logic";
import { WORDS, type WordEntry } from "./words";

const TABS = [
  { id: "practice", label: "Practice" },
  { id: "words", label: "Your words" },
] as const;

const NO_WORDS = {
  icon: BookAIcon,
  title: "No words yet",
  line: "Hover or tap an underlined word in a chat reply. It shows up here to practice.",
  action: { label: "Open chat", to: "/" },
};

/** The Words page: a quiz on the words you opened, and the list of them. */
export function WordsPage() {
  return (
    <RailWindow title="Words" tabs={TABS}>
      {(tab) => (tab === "words" ? <YourWords /> : <Practice />)}
    </RailWindow>
  );
}

interface Question {
  readonly entry: WordEntry;
  readonly choices: readonly WordEntry[];
}

function ask(skip?: string): Question | null {
  const { practice, known, found } = useWordHelpStore.getState();
  const entry = wordById(nextQuizWord(practice, known, skip) ?? "", found);
  return entry ? { entry, choices: quizChoices(entry, WORDS) } : null;
}

function Practice() {
  const hasWords = useWordHelpStore((state) => Object.keys(state.practice).length > 0);
  const recordAnswer = useWordHelpStore((state) => state.recordAnswer);
  const markKnown = useWordHelpStore((state) => state.markKnown);
  const [question, setQuestion] = useState<Question | null>(() => ask());
  const [picked, setPicked] = useState<string | null>(null);

  const next = (skip?: string) => {
    setPicked(null);
    setQuestion(ask(skip));
  };

  if (!question) {
    return hasWords ? (
      <WindowEmpty
        icon={CheckIcon}
        title="You know every word you opened"
        line="Open more underlined words in chat to keep practicing."
        action={{ label: "Open chat", to: "/" }}
      />
    ) : (
      <WindowEmpty {...NO_WORDS} />
    );
  }

  const { entry, choices } = question;
  const answered = picked !== null;
  const right = picked === entry.id;
  const choose = (id: string) => {
    if (answered) return;
    setPicked(id);
    recordAnswer(entry.id, id === entry.id);
  };

  return (
    <section
      aria-labelledby="word-quiz-term"
      className="mx-auto flex w-full max-w-xl flex-col gap-4"
    >
      <h2 id="word-quiz-term" className="text-xl font-semibold">
        What does “{entry.term}” mean?
      </h2>
      <div className="flex flex-col gap-2">
        {choices.map((choice) => {
          const isAnswer = choice.id === entry.id;
          return (
            <button
              key={choice.id}
              type="button"
              aria-disabled={answered}
              onClick={() => choose(choice.id)}
              className={cn(
                "rounded-lg border border-border px-4 py-3 text-left text-sm transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                !answered && "hover:bg-accent",
                answered && isAnswer && "border-success bg-success/10",
                answered &&
                  !isAnswer &&
                  picked === choice.id &&
                  "border-destructive bg-destructive/10",
                answered && !isAnswer && picked !== choice.id && "opacity-60",
              )}
            >
              {choice.plain}
            </button>
          );
        })}
      </div>
      {answered ? (
        <div className="flex flex-col gap-3">
          <p role="status" className="text-sm">
            <span className="font-medium">{right ? "Right." : "Not quite."}</span>{" "}
            <span className="text-muted-foreground italic">{entry.example}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => next(entry.id)}>Next word</Button>
            <Button
              variant="ghost"
              onClick={() => {
                markKnown(entry.id);
                next(entry.id);
              }}
            >
              <CheckIcon aria-hidden />I know this
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function YourWords() {
  const practice = useWordHelpStore((state) => state.practice);
  const known = useWordHelpStore((state) => state.known);
  const markKnown = useWordHelpStore((state) => state.markKnown);
  const unmarkKnown = useWordHelpStore((state) => state.unmarkKnown);
  const found = useWordHelpStore((state) => state.found);
  const entries = Object.keys(practice)
    .map((id) => wordById(id, found))
    .filter((entry): entry is WordEntry => entry !== undefined)
    .toSorted((a, b) => a.term.localeCompare(b.term));

  if (entries.length === 0) return <WindowEmpty {...NO_WORDS} />;
  return (
    <ul className="mx-auto flex w-full max-w-2xl flex-col divide-y divide-border">
      {entries.map((entry) => {
        const isKnown = known.includes(entry.id);
        return (
          <li key={entry.id} className="flex items-start gap-3 py-3">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="flex items-center gap-2 text-sm font-medium">
                {entry.term}
                {isKnown ? <Badge variant="outline">Known</Badge> : null}
              </p>
              <p className="text-sm text-muted-foreground">{entry.plain}</p>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => (isKnown ? unmarkKnown(entry.id) : markKnown(entry.id))}
            >
              {isKnown ? "Practice again" : "I know this"}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
