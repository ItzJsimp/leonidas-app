import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useState, type DragEvent } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { statusChipProps } from "./TaskBadges";
import { useElementWidth } from "./useElementWidth";
import { rowLayoutFor } from "./taskColumns.logic";
import { TasksEmpty, type TasksEmptyContext } from "./TaskEmptyStates";
import {
  monthLabel,
  monthWeeks,
  shiftMonth,
  tasksByDay,
  todayIso,
  undatedTasks,
} from "./taskCalendar.logic";
import type { TaskView } from "./taskBoard.logic";
import type { TaskActions } from "./taskBoard.types";
import { Tip } from "~/components/twoState/Tip";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
/** Tasks a day cell lists before it says "+N more". */
const PER_DAY = 3;
/** Tasks the No due date tray lists before "Show more". */
const TRAY_PAGE = 8;
const DRAG_TYPE = "application/x-leonidas-task";

function TaskChip(props: {
  readonly task: TaskView;
  readonly selected: boolean;
  readonly canDrag: boolean;
  readonly onSelect: (task: TaskView) => void;
}) {
  const { task } = props;
  const look = statusChipProps(task.status);
  return (
    <button
      type="button"
      draggable={props.canDrag}
      onDragStart={(event: DragEvent) => {
        event.dataTransfer.setData(DRAG_TYPE, task.id);
        event.dataTransfer.effectAllowed = "move";
      }}
      onClick={() => props.onSelect(task)}
      aria-current={props.selected ? "true" : undefined}
      // The chip wears the status fill, so a month reads at a glance; the title keeps its words.
      style={look.style}
      className={cn(
        "flex min-h-6 w-full min-w-0 cursor-pointer items-center rounded-sm border px-1.5 text-left text-xs leading-tight outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        look.className,
        props.selected && "ring-2 ring-foreground ring-inset",
      )}
    >
      <span className="truncate">{task.title}</span>
    </button>
  );
}

/** The Calendar view: the whole month in 5 or 6 weeks, plus a tray of tasks with no due date. */
export function TaskCalendar(props: {
  readonly tasks: ReadonlyArray<TaskView>;
  readonly now: number;
  readonly actions: TaskActions;
  readonly selectedId: string | null;
  readonly onSelect: (task: TaskView) => void;
  readonly empty: TasksEmptyContext;
}) {
  const { tasks, actions } = props;
  const today = todayIso(props.now);
  const nowDate = new Date(props.now);
  const start = { year: nowDate.getFullYear(), month: nowDate.getMonth() };
  const [shown, setShown] = useState(start);
  const [overDay, setOverDay] = useState<string | null>(null);
  const [trayOpen, setTrayOpen] = useState(false);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const weeks = monthWeeks(shown.year, shown.month);
  const byDay = tasksByDay(tasks);
  const undated = undatedTasks(tasks);
  const tasksById = new Map(tasks.map((task) => [task.id, task]));
  const canDrag = actions.canEdit;
  const { ref: sizeRef, width } = useElementWidth<HTMLDivElement>();
  // On a phone a day cell is too small to list titles, so it shows dots and the list sits below.
  const narrow = rowLayoutFor(width) === "card";
  const [picked, setPicked] = useState<string | null>(null);
  const agendaDay = picked ?? today;

  if (tasks.length === 0) return <TasksEmpty icon={<CalendarDaysIcon />} {...props.empty} />;

  const drop = (iso: string | null) => (event: DragEvent) => {
    event.preventDefault();
    setOverDay(null);
    const task = tasksById.get(event.dataTransfer.getData(DRAG_TYPE));
    if (task && (task.due ?? null) !== iso) actions.setDue(task, iso);
  };
  const allowDrop = (iso: string) => (event: DragEvent) => {
    if (!canDrag || !event.dataTransfer.types.includes(DRAG_TYPE)) return;
    event.preventDefault();
    setOverDay(iso);
  };
  const monthIsNow = shown.year === start.year && shown.month === start.month;
  const trayShown = trayOpen ? undated : undated.slice(0, TRAY_PAGE);

  return (
    <div
      ref={sizeRef}
      className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3 @4xl/tasks:flex-row"
    >
      <section aria-label="Calendar" className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-1 pb-2">
          <h2
            className="min-w-0 flex-1 truncate font-semibold text-base tabular-nums"
            aria-live="polite"
          >
            {monthLabel(shown.year, shown.month)}
          </h2>
          <Tip text="Previous month">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Previous month"
              onClick={() => setShown((current) => shiftMonth(current.year, current.month, -1))}
            >
              <ChevronLeftIcon />
            </Button>
          </Tip>
          <Button
            variant="outline"
            size="compact"
            disabled={monthIsNow}
            onClick={() => setShown(start)}
          >
            Today
          </Button>
          <Tip text="Next month">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Next month"
              onClick={() => setShown((current) => shiftMonth(current.year, current.month, 1))}
            >
              <ChevronRightIcon />
            </Button>
          </Tip>
        </div>
        <div className="grid grid-cols-7 border-b text-muted-foreground text-xs">
          {WEEKDAYS.map((day) => (
            <div key={day} className="px-1.5 pb-1 font-medium">
              {day}
            </div>
          ))}
        </div>
        <div
          className="grid min-h-0 flex-1 overflow-y-auto border-l"
          style={{ gridTemplateRows: `repeat(${weeks.length}, minmax(5.5rem, 1fr))` }}
        >
          {weeks.map((week) => (
            <div key={week[0]!.iso} className="grid grid-cols-7">
              {week.map((day) => {
                const list = byDay.get(day.iso) ?? [];
                const expanded = openDay === day.iso;
                const shownList = expanded ? list : list.slice(0, PER_DAY);
                return (
                  <div
                    key={day.iso}
                    onDragOver={allowDrop(day.iso)}
                    onDragLeave={() =>
                      setOverDay((current) => (current === day.iso ? null : current))
                    }
                    onDrop={drop(day.iso)}
                    className={cn(
                      "relative flex min-w-0 flex-col gap-1 border-r border-b p-1",
                      narrow && agendaDay === day.iso && "bg-sidebar-row-active",
                      !day.inMonth && "bg-muted/30",
                      overDay === day.iso && "bg-accent",
                    )}
                  >
                    <span
                      className={cn(
                        "inline-flex size-6 items-center justify-center self-start rounded-full text-xs tabular-nums",
                        day.iso === today
                          ? "bg-state font-medium text-state-foreground"
                          : day.inMonth
                            ? "text-foreground"
                            : "text-muted-foreground",
                      )}
                      aria-label={day.iso === today ? `${day.day}, today` : undefined}
                    >
                      {day.day}
                    </span>
                    {narrow ? (
                      <button
                        type="button"
                        aria-label={`${day.iso}, ${list.length} tasks`}
                        aria-pressed={agendaDay === day.iso}
                        onClick={() => setPicked(day.iso)}
                        className="absolute inset-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                      />
                    ) : (
                      shownList.map((task) => (
                        <TaskChip
                          key={task.id}
                          task={task}
                          canDrag={canDrag}
                          selected={props.selectedId === task.id}
                          onSelect={props.onSelect}
                        />
                      ))
                    )}
                    {narrow && list.length > 0 ? (
                      <span aria-hidden className="flex flex-wrap gap-0.5">
                        {list.slice(0, 4).map((task) => (
                          <span
                            key={task.id}
                            style={statusChipProps(task.status).style}
                            className={cn(
                              "size-1.5 rounded-full",
                              statusChipProps(task.status).className,
                            )}
                          />
                        ))}
                      </span>
                    ) : null}
                    {!narrow && list.length > PER_DAY ? (
                      <button
                        type="button"
                        className="cursor-pointer rounded-sm px-1 text-left text-muted-foreground text-xs outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                        aria-expanded={expanded}
                        onClick={() => setOpenDay(expanded ? null : day.iso)}
                      >
                        {expanded ? "Show less" : `+${list.length - PER_DAY} more`}
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        {narrow ? (
          <section aria-label={`Tasks due ${agendaDay}`} className="flex flex-col gap-1 pt-3">
            <h3 className="font-medium text-sm tabular-nums">{agendaDay}</h3>
            {(byDay.get(agendaDay) ?? []).length === 0 ? (
              <p className="text-muted-foreground text-xs">Nothing is due this day.</p>
            ) : (
              (byDay.get(agendaDay) ?? []).map((task) => (
                <TaskChip
                  key={task.id}
                  task={task}
                  canDrag={false}
                  selected={props.selectedId === task.id}
                  onSelect={props.onSelect}
                />
              ))
            )}
          </section>
        ) : null}
      </section>
      <aside
        aria-label="No due date"
        onDragOver={allowDrop("tray")}
        onDragLeave={() => setOverDay((current) => (current === "tray" ? null : current))}
        onDrop={drop(null)}
        className={cn(
          "flex max-h-56 min-h-0 shrink-0 flex-col gap-2 rounded-lg border bg-card p-2 @4xl/tasks:max-h-none @4xl/tasks:w-64",
          overDay === "tray" && "bg-accent",
        )}
      >
        <h2 className="flex items-center gap-2 px-1 font-medium text-sm">
          No due date
          <span className="font-normal text-muted-foreground text-xs tabular-nums">
            {undated.length}
          </span>
        </h2>
        <div className="flex min-h-0 flex-col gap-1 overflow-y-auto">
          {undated.length === 0 ? (
            <p className="px-1 text-muted-foreground text-xs">Every task here has a date.</p>
          ) : (
            trayShown.map((task) => (
              <TaskChip
                key={task.id}
                task={task}
                canDrag={canDrag}
                selected={props.selectedId === task.id}
                onSelect={props.onSelect}
              />
            ))
          )}
          {undated.length > TRAY_PAGE ? (
            <Button variant="ghost" size="compact" onClick={() => setTrayOpen((open) => !open)}>
              {trayOpen ? "Show less" : `Show ${undated.length - TRAY_PAGE} more`}
            </Button>
          ) : null}
        </div>
        {canDrag ? (
          <p className="px-1 text-muted-foreground text-xs">
            Drag a task onto a day to set its date.
          </p>
        ) : null}
      </aside>
    </div>
  );
}
