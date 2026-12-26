import { useSortable } from "@dnd-kit/sortable";
import { type EnvironmentId, AuthOrchestrationOperateScope } from "@t3tools/contracts";
import {
  AlarmClockIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  MessageCircleQuestionIcon,
  ShieldQuestionIcon,
} from "lucide-react";
import { type ReactNode } from "react";
import { useEnvironmentScope } from "../../state/session";
import {
  animateSidebarLayoutChanges,
  type SidebarHeadingStatus,
  type SidebarListMarker,
  sidebarMarkerId,
} from "../Sidebar.logic";
import { cn } from "~/lib/utils";
import { CSS } from "@dnd-kit/utilities";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";

// Subset of useSortable applied to a thread row's root <li>. Listeners go
// on the whole row (no dedicated handle): the pointer sensor's distance
// constraint keeps plain clicks working, and we skip dnd-kit's aria
// attributes since there is no keyboard sensor and the row body already
// carries its own button semantics.
export type SortableThreadRowBag = Pick<
  ReturnType<typeof useSortable>,
  "listeners" | "setNodeRef" | "transform" | "transition" | "isDragging"
>;

export function SortableThreadRow(props: {
  id: string;
  disabled: boolean;
  contextDrag: boolean;
  environmentId: EnvironmentId;
  children: (bag: SortableThreadRowBag) => ReactNode;
}) {
  const canOperateThread = useEnvironmentScope(props.environmentId, AuthOrchestrationOperateScope);
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: props.id,
    disabled: { draggable: props.disabled || !canOperateThread },
    animateLayoutChanges: animateSidebarLayoutChanges,
  });
  const bag: SortableThreadRowBag = {
    listeners,
    setNodeRef,
    transform: props.contextDrag ? null : transform,
    // The lifted row normally follows the pointer without a transition.
    // When it becomes a context ghost, glide its sidebar copy back home.
    transition: props.contextDrag && isDragging ? "transform 150ms ease-out" : transition,
    isDragging: isDragging && !props.contextDrag,
  };
  return props.children(bag);
}

// Structural list items: the section headers and the
// empty-section placeholders take part in the sortable list so they shift
// with the rows and the gap can open on either side of them. They can't be
// picked up, and a marker is the sortable `over` when the pointer is on it,
// which resolveSidebarDropTarget turns into the section the gap sits in.
function SortableSidebarMarker(props: {
  marker: SidebarListMarker;
  className?: string;
  children?: ReactNode;
  "data-testid"?: string;
}) {
  const { setNodeRef, transform, transition } = useSortable({
    id: sidebarMarkerId(props.marker),
    disabled: { draggable: true },
    animateLayoutChanges: animateSidebarLayoutChanges,
  });
  return (
    <li
      ref={setNodeRef}
      data-thread-selection-safe
      data-testid={props["data-testid"]}
      className={cn("list-none", props.className)}
      style={{
        transform: CSS.Translate.toString(transform),
        // A newly revealed target must not slide from its hidden position.
        transition: props.marker.endsWith("-placeholder") ? "none" : transition,
        visibility: transform?.scaleY === 0 ? "hidden" : undefined,
      }}
    >
      {props.children}
    </li>
  );
}

function SortableSidebarGroupItem(props: { id: string; className?: string; children?: ReactNode }) {
  const { setNodeRef, transform, transition } = useSortable({
    id: `group:${props.id}`,
    disabled: { draggable: true },
    animateLayoutChanges: animateSidebarLayoutChanges,
  });
  return (
    <li
      ref={setNodeRef}
      role="presentation"
      data-thread-selection-safe
      className={cn("list-none", props.className)}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        visibility: transform?.scaleY === 0 ? "hidden" : undefined,
      }}
    >
      {props.children}
    </li>
  );
}

// Empty targets stay measurable without reserving space at rest. The sorting
// strategy opens their hint space during a drag.
export function SidebarSectionPlaceholder(props: {
  marker: "active-placeholder" | "settled-placeholder";
  label: string;
  showHint: boolean;
  isDropTarget: boolean;
}) {
  return (
    <SortableSidebarMarker
      marker={props.marker}
      data-testid={`sidebar-${props.marker}`}
      className="relative mx-0.5 -mb-px h-0"
    >
      {props.showHint ? (
        <div
          className={cn(
            "absolute inset-x-0 top-0 flex h-9 items-center justify-center rounded-md border border-dashed border-sidebar-foreground/25 text-xs text-sidebar-foreground/80",
            props.isDropTarget && "border-primary/40 bg-primary/5 text-primary",
          )}
        >
          {props.label}
        </div>
      ) : null}
    </SortableSidebarMarker>
  );
}

// Pointer travel before a press on a row starts a drag, or a press on its
// action button starts a sweep. Shorter presses stay clicks.
export const SIDEBAR_DRAG_DISTANCE = 6;

export type SidebarSweepAction = "settle" | "unsettle" | "unsnooze";

// Zero-height markers reserve no label space at rest. During a drag the
// sorting strategy opens 24px for a 16px label with 4px clearance on each side.
export const SIDEBAR_DRAG_LABEL_HEIGHT = 24;

export function SidebarDragBoundary(props: {
  marker: "pinned-header" | "pinned-divider";
  label: string;
  visible: boolean;
  isDropTarget: boolean;
}) {
  return (
    <SortableSidebarMarker
      marker={props.marker}
      data-testid={`sidebar-${props.marker}`}
      className="pointer-events-none relative mx-0.5 -mb-px h-0"
    >
      {props.visible ? (
        <div className="sidebar-drag-boundary-label absolute inset-x-2 top-1 flex h-4 items-center gap-2">
          <span
            className={cn(
              "shrink-0 text-xs font-medium",
              props.isDropTarget ? "text-primary" : "text-sidebar-foreground/80",
            )}
          >
            {props.label}
          </span>
          <span
            aria-hidden
            className={cn(
              "h-px flex-1",
              props.isDropTarget ? "bg-primary/50" : "bg-sidebar-foreground/25",
            )}
          />
        </div>
      ) : null}
    </SortableSidebarMarker>
  );
}

// Shelf headers stay visible and keep their measured height while dragging.
export function SidebarSectionHeader(props: {
  marker: "working-header" | "subagents-header" | "snoozed-header" | "settled-header";
  label: string;
  /** A muted trailing count, shown open or closed. */
  count: number;
  /** The main column: the label lines up with the rows and draws no rule. */
  calm?: boolean;
  className?: string;
  // While dragging, the settled header reads at full strength and takes the
  // accent while the lifted row is over it.
  dragging?: boolean;
  isDropTarget?: boolean;
  toggle: { expanded: boolean; onToggle: () => void };
}) {
  const shelf =
    props.marker === "working-header"
      ? "working"
      : props.marker === "subagents-header"
        ? "subagents"
        : props.marker === "snoozed-header"
          ? "snoozed"
          : "settled";
  return (
    <SortableSidebarMarker
      marker={props.marker}
      data-testid={`sidebar-${props.marker}`}
      className={cn("mt-1.5 h-8 first:mt-0", !props.calm && "mx-0.5", props.className)}
    >
      <CollapsibleSectionHeader
        variant={props.calm ? "panel" : "default"}
        onClick={props.toggle.onToggle}
        expanded={props.toggle.expanded}
        tone={props.isDropTarget ? "accent" : props.dragging ? "emphasized" : "muted"}
        accessory={<span className="text-2xs font-normal tabular-nums">{props.count}</span>}
        data-testid={`sidebar-${shelf}-shelf-toggle`}
      >
        {props.label}
      </CollapsibleSectionHeader>
    </SortableSidebarMarker>
  );
}

/** Filled while the finish is unread, outline once seen. */
export function DoneCheckIcon({ unread }: { unread: boolean }) {
  return (
    <CircleCheckIcon
      aria-hidden
      data-unread={unread || undefined}
      className={cn("size-4 shrink-0", unread && "fill-current [&>path]:stroke-sidebar")}
    />
  );
}

const HEADING_STATUS = {
  approval: {
    label: "Needs permission",
    Icon: ShieldQuestionIcon,
    tone: "text-warning-foreground",
  },
  input: {
    label: "Input",
    Icon: MessageCircleQuestionIcon,
    tone: "text-indigo-600 dark:text-indigo-300",
  },
  failed: { label: "Failed", Icon: CircleAlertIcon, tone: "text-error-foreground" },
  limited: { label: "Limited", Icon: CircleAlertIcon, tone: "text-warning-foreground" },
  woke: { label: "Woke", Icon: AlarmClockIcon, tone: "text-warning-foreground" },
  done: { label: "Done, unread", Icon: null, tone: "text-success-foreground" },
  working: { label: "Working", Icon: CircleDashedIcon, tone: "text-info-foreground" },
} as const;

/** What a collapsed heading is hiding, as one icon. */
function HeadingStatus({ status }: { status: SidebarHeadingStatus }) {
  const { label, Icon, tone } = HEADING_STATUS[status];
  return (
    <span data-testid={`sidebar-heading-status-${status}`} className={cn("inline-flex", tone)}>
      {Icon ? <Icon aria-hidden className="size-3.5" /> : <DoneCheckIcon unread />}
      <span className="sr-only">{label}</span>
    </span>
  );
}

// Collapsible Pinned / Date / Status / Project / Account section header matching shelf headers.
export function SidebarGroupHeading(props: {
  id?: string;
  label: string;
  count: number;
  /** The main column: the label lines up with the rows and draws no rule or count. */
  calm?: boolean;
  expanded?: boolean;
  onToggle?: () => void;
  tone?: "muted" | "emphasized" | "accent";
  sortable?: boolean;
  status?: SidebarHeadingStatus | null | undefined;
}) {
  const header = (
    <CollapsibleSectionHeader
      variant={props.calm ? "panel" : "default"}
      expanded={props.expanded ?? true}
      onClick={props.onToggle}
      tone={props.tone ?? "muted"}
      accessory={
        <span className="inline-flex items-center gap-1.5">
          {props.status ? <HeadingStatus status={props.status} /> : null}
          {props.calm ? null : (
            <span className="text-2xs font-normal tabular-nums">{props.count}</span>
          )}
        </span>
      }
      data-testid={props.id ? `sidebar-group-toggle-${props.id}` : undefined}
    >
      {props.label}
    </CollapsibleSectionHeader>
  );

  if (props.sortable && props.id) {
    return (
      <SortableSidebarGroupItem
        id={props.id}
        className={cn("pt-1.5 first:pt-0", !props.calm && "mx-0.5")}
      >
        {header}
      </SortableSidebarGroupItem>
    );
  }

  return (
    <li role="presentation" className={cn("mt-1.5 list-none first:mt-0", !props.calm && "mx-0.5")}>
      {header}
    </li>
  );
}
