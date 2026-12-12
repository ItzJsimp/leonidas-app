import { Skeleton } from "~/components/ui/skeleton";

const ROWS = 12;

/**
 * The Table while tasks load. Every row is 40 px, the height of a real row, so the page does not
 * move when the tasks arrive.
 */
export function TaskSkeleton() {
  return (
    <div role="status" aria-label="Loading tasks" aria-busy="true" className="flex flex-col">
      {Array.from({ length: ROWS }, (_, index) => (
        <div key={index} className="flex h-10 shrink-0 items-center gap-3 border-b px-3">
          <Skeleton className="size-4" />
          {/* Two title widths, so the block reads as text and not as a grid of equal bars. */}
          {index % 2 === 0 ? (
            <Skeleton className="h-3.5 w-3/5" />
          ) : (
            <Skeleton className="h-3.5 w-2/5" />
          )}
          <Skeleton className="ml-auto hidden h-4 w-20 @2xl/tasks:block" />
          <Skeleton className="hidden h-4 w-16 @2xl/tasks:block" />
          <Skeleton className="hidden h-4 w-24 @4xl/tasks:block" />
        </div>
      ))}
    </div>
  );
}
