import { ChevronDownIcon, ExternalLinkIcon, FileTextIcon } from "lucide-react";
import { lazy, Suspense, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { MiddleTruncate } from "~/components/ui/middle-truncate";
import { type TaskView } from "./taskBoard.logic";

// Markdown is a large module; load it only when a task with a description is opened.

export const ChatMarkdown = lazy(() => import("~/components/ChatMarkdown"));

const DESCRIPTION_COLLAPSE_AFTER = 600;

function issueLabel(url: string): string {
  const match = /\/issues\/(\d+)/.exec(url);
  return match ? `GitHub issue #${match[1]}` : "GitHub issue";
}

export function Section(props: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2" aria-label={props.title}>
      <h3 className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
        {props.title}
      </h3>
      {props.children}
    </section>
  );
}

export function Property(props: { readonly label: string; readonly children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground text-xs">{props.label}</dt>
      <dd className="min-w-0 text-sm">{props.children}</dd>
    </>
  );
}

export function PlainText(props: { readonly text: string }) {
  return <p className="whitespace-pre-wrap text-sm wrap-anywhere text-foreground">{props.text}</p>;
}

export function Description(props: { readonly text: string }) {
  const [expanded, setExpanded] = useState(false);
  const long = props.text.length > DESCRIPTION_COLLAPSE_AFTER;
  const collapsed = long && !expanded;
  return (
    <div className="flex flex-col items-start gap-1">
      <div
        className={
          collapsed
            ? "max-h-40 w-full overflow-hidden [mask-image:linear-gradient(to_bottom,black_65%,transparent)]"
            : "w-full"
        }
      >
        <Suspense fallback={<PlainText text={props.text} />}>
          <ChatMarkdown text={props.text} cwd={undefined} className="text-sm" />
        </Suspense>
      </div>
      {long ? (
        <Button
          variant="ghost-muted"
          size="xs"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          <ChevronDownIcon className={expanded ? "rotate-180" : undefined} />
          {expanded ? "Show less" : "Show more"}
        </Button>
      ) : null}
    </div>
  );
}

export function Source(props: { readonly task: TaskView }) {
  const { task } = props;
  if (task.sourceFile) {
    return (
      <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 font-mono text-xs">
        <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <MiddleTruncate value={task.sourceFile} />
      </span>
    );
  }
  if (task.issueUrl) {
    return (
      <a
        href={task.issueUrl}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 text-foreground text-sm underline-offset-2 hover:underline"
      >
        {issueLabel(task.issueUrl)}
        <ExternalLinkIcon className="size-3.5 text-muted-foreground" aria-hidden />
      </a>
    );
  }
  return <span>Shared board</span>;
}
