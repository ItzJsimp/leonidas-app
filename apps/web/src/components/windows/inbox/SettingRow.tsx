import type { ReactNode } from "react";

export function SettingRow({
  title,
  description,
  note,
  children,
}: {
  readonly title: string;
  readonly description: string;
  readonly note?: string | null;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm text-foreground">{title}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
        {note ? <p className="mt-0.5 text-xs text-destructive-foreground">{note}</p> : null}
      </div>
      {children}
    </div>
  );
}
