import {
  TASK_PROPERTY_TYPES,
  type TaskBoardProperties,
  type TaskBoardWorkspaceProject,
} from "@t3tools/contracts";
import { XIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Popover, PopoverPopup } from "~/components/ui/popover";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { hasOptions, propertiesOf, PROPERTY_TYPE_LABELS } from "./taskProperties.logic";
import type { PropertyChange } from "./useTaskProperties";

/** What the form opens for: a new property (`key` null) or one to change, and where it points. */
export type PropertyFormTarget = {
  readonly key: string | null;
  readonly slug: string;
  readonly anchor: Element | null;
};

type FormProps = {
  readonly target: PropertyFormTarget;
  readonly byProject: TaskBoardProperties;
  readonly projects: ReadonlyArray<TaskBoardWorkspaceProject>;
  /** How many tasks hold a value, for the delete question. */
  readonly countValues: (slug: string, key: string) => number;
  readonly onSave: (change: PropertyChange) => Promise<string | null>;
  readonly onClose: () => void;
};

const TYPE_ITEMS = TASK_PROPERTY_TYPES.map((value) => ({
  value,
  label: PROPERTY_TYPE_LABELS[value],
}));

function Field(props: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted-foreground text-xs">{props.label}</span>
      {props.children}
    </div>
  );
}

function Picker<T extends string>(props: {
  readonly label: string;
  readonly value: T;
  readonly items: ReadonlyArray<{ readonly value: T; readonly label: string }>;
  readonly onChange: (value: T) => void;
}) {
  return (
    <Field label={props.label}>
      <Select
        value={props.value}
        items={props.items}
        onValueChange={(value) => value && props.onChange(value as T)}
      >
        <SelectTrigger size="sm" aria-label={props.label} className="max-sm:min-h-11">
          <SelectValue />
        </SelectTrigger>
        <SelectPopup>
          {props.items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
    </Field>
  );
}

function PropertyFormBody(props: FormProps) {
  const { target, byProject } = props;
  const [slug, setSlug] = useState(target.slug);
  const saved = propertiesOf(byProject, slug).find((item) => item.key === target.key);
  const [label, setLabel] = useState(saved?.label ?? "");
  const [type, setType] = useState(saved?.type ?? "text");
  const [options, setOptions] = useState<ReadonlyArray<string>>(saved?.options ?? []);
  const [option, setOption] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const problemId = useId();

  const project = props.projects.find((item) => item.slug.toLowerCase() === slug.toLowerCase());
  const projectItems = [
    ...props.projects.map((item) => ({ value: item.slug, label: item.name })),
    ...(props.projects.some((item) => item.slug === "general")
      ? []
      : [{ value: "general", label: "No project" }]),
  ].filter(
    // Two projects can hold the same key. An edit is for one of them.
    (item) =>
      target.key === null ||
      propertiesOf(byProject, item.value).some((entry) => entry.key === target.key),
  );

  const withTyped = () => {
    const next = option.trim();
    return next && !options.includes(next) ? [...options, next] : options;
  };
  const addOption = () => {
    setOptions(withTyped());
    setOption("");
  };
  const send = async (property: PropertyChange["property"]) => {
    setBusy(true);
    const failed = await props.onSave({ projectSlug: slug, key: target.key, property });
    setBusy(false);
    setProblem(failed);
    if (failed === null) props.onClose();
    else setDeleting(false);
  };
  const submit = () => {
    if (!label.trim()) return setProblem("Enter a name.");
    const list = withTyped();
    if (hasOptions(type) && list.length === 0) return setProblem("Add at least one option.");
    void send({ label: label.trim(), type, ...(hasOptions(type) ? { options: list } : {}) });
  };

  if (deleting && target.key !== null) {
    const count = props.countValues(slug, target.key);
    return (
      <div className="flex flex-col gap-3">
        <h3 className="font-medium text-sm">Delete {saved?.label}?</h3>
        <p className="text-muted-foreground text-xs">
          {count === 0
            ? "No task holds a value for it."
            : `${count} ${count === 1 ? "task loses its value" : "tasks lose their values"}. You cannot undo this.`}
        </p>
        <div className="flex justify-end gap-2">
          <Button
            size="sm"
            variant="ghost-muted"
            className="max-sm:min-h-11"
            disabled={busy}
            onClick={() => setDeleting(false)}
          >
            Keep it
          </Button>
          <Button
            size="sm"
            variant="destructive"
            className="max-sm:min-h-11"
            disabled={busy}
            onClick={() => void send(null)}
          >
            Delete property
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        // The form sits in the page's React tree; the page must not see this submit.
        event.stopPropagation();
        if (!busy) submit();
      }}
    >
      <h3 className="font-medium text-sm">
        {target.key === null ? "New property" : "Edit property"}
      </h3>
      <Field label="Name">
        <Input
          autoFocus
          size="sm"
          aria-label="Name"
          aria-describedby={problem ? problemId : undefined}
          value={label}
          maxLength={60}
          onChange={(event) => setLabel(event.target.value)}
        />
      </Field>
      {projectItems.length > 1 ? (
        <Picker
          label="Project"
          value={slug}
          items={projectItems}
          onChange={(next) => {
            setSlug(next);
            const other = propertiesOf(byProject, next).find((item) => item.key === target.key);
            if (!other) return;
            setLabel(other.label);
            setType(other.type);
            setOptions(other.options ?? []);
          }}
        />
      ) : null}
      <Picker label="Type" value={type} items={TYPE_ITEMS} onChange={setType} />
      {hasOptions(type) ? (
        <Field label="Options">
          <ul className="flex flex-col gap-1">
            {options.map((item) => (
              <li
                key={item}
                className="flex min-h-7 items-center justify-between gap-2 rounded-md border border-border pl-2 text-sm"
              >
                <span className="min-w-0 truncate">{item}</span>
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost-muted"
                  aria-label={`Remove ${item}`}
                  className="max-sm:size-11 pointer-coarse:size-11"
                  onClick={() => setOptions(options.filter((entry) => entry !== item))}
                >
                  <XIcon aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
          <Input
            size="sm"
            aria-label="Add an option"
            placeholder="Add an option"
            value={option}
            maxLength={80}
            onChange={(event) => setOption(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || !option.trim()) return;
              event.preventDefault();
              addOption();
            }}
          />
        </Field>
      ) : null}
      {project?.repository ? (
        <p className="text-muted-foreground text-xs">
          Anyone who can open {project.repository} can see these values.
        </p>
      ) : null}
      {problem ? (
        <p id={problemId} role="alert" className="text-error-foreground text-xs">
          {problem}
        </p>
      ) : null}
      <div className="flex items-center justify-end gap-2">
        {target.key === null ? null : (
          <Button
            type="button"
            size="sm"
            variant="destructive-outline"
            className="mr-auto max-sm:min-h-11"
            disabled={busy}
            onClick={() => setDeleting(true)}
          >
            Delete
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="ghost-muted"
          className="max-sm:min-h-11"
          onClick={props.onClose}
        >
          Cancel
        </Button>
        <Button type="submit" size="sm" className="max-sm:min-h-11" disabled={busy}>
          {target.key === null ? "Add property" : "Save"}
        </Button>
      </div>
    </form>
  );
}

/** The one property form of the page: a popover at its target, a bottom sheet on a phone. */
export function PropertyForm(
  props: Omit<FormProps, "target"> & { readonly target: PropertyFormTarget | null },
) {
  const { target } = props;
  return (
    <Popover open={target !== null} onOpenChange={(open) => !open && props.onClose()}>
      {target ? (
        <PopoverPopup align="end" width="md" anchor={target.anchor}>
          <PropertyFormBody {...props} target={target} />
        </PopoverPopup>
      ) : null}
    </Popover>
  );
}
