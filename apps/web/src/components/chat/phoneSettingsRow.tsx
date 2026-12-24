import { ChevronRightIcon, type LucideIcon } from "lucide-react";

/** One row of the phone chat settings sheet: what it is, the choice now, and a chevron. */
export const PHONE_ROW_CLASS =
  "ms-0 flex h-12 w-full min-w-0 items-center justify-start gap-3 rounded-none border-0 px-3 text-left text-sm font-normal outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

export function PhoneRowContent(props: {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly value: string;
}) {
  const Icon = props.icon;
  return (
    <>
      <Icon aria-hidden className="size-4.5 shrink-0 text-muted-foreground" />
      <span className="shrink-0 text-foreground">{props.label}</span>
      <span className="ml-auto min-w-0 truncate text-muted-foreground">{props.value}</span>
      <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </>
  );
}
