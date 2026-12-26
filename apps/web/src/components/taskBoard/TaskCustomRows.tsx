import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { ROW_VALUE_CLASS } from "~/components/ui/select";
import { cn } from "~/lib/utils";
import { PropertyCell, PropertyFace } from "./PropertyCell";
import { PropertyForm, type PropertyFormTarget } from "./PropertyForm";
import type { TaskView } from "./taskBoard.logic";
import type { TaskActions, TaskContext } from "./taskBoard.types";
import { Empty, PropertyRow } from "./TaskPropertyRows";
import { shownProperties } from "./taskProperties.logic";

/**
 * The task's custom properties in the peek, then "Add a property". The name of a property opens
 * its form, so a phone, which has no column headers, can also change or delete one.
 */
export function TaskCustomRows(props: {
  readonly task: TaskView;
  readonly context: TaskContext;
  readonly actions: TaskActions;
  readonly busy: boolean;
}) {
  const { task, context, actions } = props;
  const { properties } = context;
  // The form lives here and not on the page: on a phone the peek is a modal sheet.
  const [form, setForm] = useState<PropertyFormTarget | null>(null);
  const open = (key: string | null, anchor: Element) =>
    setForm({ key, slug: task.section, anchor });
  return (
    <>
      {shownProperties(properties.byProject, task).map(({ property, defined }) => {
        const face = {
          property,
          value: task.props?.[property.key],
          team: context.team,
          empty: <Empty />,
        };
        return (
          <PropertyRow
            key={property.key}
            label={
              defined && properties.canEdit ? (
                <button
                  type="button"
                  aria-label={`Edit property ${property.label}`}
                  className="-mx-1 max-w-full cursor-pointer truncate rounded-sm px-1 text-left outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-sm:min-h-11"
                  onClick={(event) => open(property.key, event.currentTarget)}
                >
                  {property.label}
                </button>
              ) : (
                <span className="block truncate">{property.label}</span>
              )
            }
          >
            {defined ? (
              <PropertyCell
                {...face}
                member={context.member}
                disabled={props.busy || !actions.canEdit}
                triggerClass={cn(
                  "inline-flex min-h-7 cursor-pointer items-center border text-left outline-none disabled:pointer-events-none disabled:opacity-64",
                  ROW_VALUE_CLASS,
                )}
                onChange={(value) => actions.setProperty(task, property.key, value)}
              />
            ) : (
              <PropertyFace {...face} />
            )}
          </PropertyRow>
        );
      })}
      {properties.canEdit ? (
        <div className="col-span-full">
          <Button
            size="sm"
            variant="ghost-muted"
            className="-ml-2 max-sm:min-h-11"
            onClick={(event) => open(null, event.currentTarget)}
          >
            <PlusIcon aria-hidden />
            Add a property
          </Button>
          <PropertyForm
            target={form}
            byProject={properties.byProject}
            projects={context.projects}
            countValues={properties.countValues}
            onSave={properties.save}
            onClose={() => setForm(null)}
          />
        </div>
      ) : null}
    </>
  );
}
