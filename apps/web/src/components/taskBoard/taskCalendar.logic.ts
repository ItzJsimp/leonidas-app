import type { TaskView } from "./taskBoard.logic";

export type CalendarDay = {
  /** `YYYY-MM-DD`, the same shape as a task's `due`. */
  readonly iso: string;
  readonly day: number;
  readonly inMonth: boolean;
};

const DAY_MS = 86_400_000;
const pad = (value: number) => String(value).padStart(2, "0");

export function isoOf(date: Date): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** The viewer's calendar day for a timestamp, in the shape of a task's `due`. */
export function todayIso(now: number): string {
  const date = new Date(now);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Every day the month grid shows, in weeks that start on Sunday. The grid has as many weeks as the
 * month needs (5 or 6), so no due date at the end of the month falls off the bottom.
 */
export function monthWeeks(year: number, month: number): CalendarDay[][] {
  const first = Date.UTC(year, month, 1);
  const lead = new Date(first).getUTCDay();
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const weekCount = Math.ceil((lead + length) / 7);
  const start = first - lead * DAY_MS;
  return Array.from({ length: weekCount }, (_, week) =>
    Array.from({ length: 7 }, (_, dayOfWeek) => {
      const date = new Date(start + (week * 7 + dayOfWeek) * DAY_MS);
      return {
        iso: isoOf(date),
        day: date.getUTCDate(),
        inMonth: date.getUTCMonth() === month,
      };
    }),
  );
}

/** The month `delta` months away, with the year rolled over. */
export function shiftMonth(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const index = year * 12 + month + delta;
  return { year: Math.floor(index / 12), month: ((index % 12) + 12) % 12 };
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function monthLabel(year: number, month: number): string {
  return `${MONTH_NAMES[month]} ${year}`;
}

/** Cards with a due date, by day. Tasks keep the order they came in. */
export function tasksByDay(tasks: ReadonlyArray<TaskView>): ReadonlyMap<string, TaskView[]> {
  const byDay = new Map<string, TaskView[]>();
  for (const task of tasks) {
    if (!task.due) continue;
    const list = byDay.get(task.due);
    if (list) list.push(task);
    else byDay.set(task.due, [task]);
  }
  return byDay;
}

/** Cards with no due date: the tray the user drags onto a day. */
export function undatedTasks(tasks: ReadonlyArray<TaskView>): TaskView[] {
  return tasks.filter((task) => !task.due);
}
