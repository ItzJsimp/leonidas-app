import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { createContext, type ReactNode, useContext } from "react";

import { useClientSettings, useUpdateClientSettings } from "../../hooks/useSettings";

const DETAILS_SECTION_IDS = [
  "plan",
  "project",
  "context",
  "limits",
  "connectors",
  "changes",
  "background",
  "servers",
  "subagents",
  "automations",
] as const;
export type DetailsSectionId = (typeof DETAILS_SECTION_IDS)[number];

/** Saved order first, then any section the saved list does not name, in default order. */
export function orderDetailsSections(
  saved: ReadonlyArray<string>,
  present: ReadonlyArray<DetailsSectionId>,
): DetailsSectionId[] {
  const known = new Set<string>(present);
  const head = saved.filter((id): id is DetailsSectionId => known.has(id));
  const seen = new Set<string>(head);
  return [...head, ...present.filter((id) => !seen.has(id))];
}

type DragHandle = Pick<ReturnType<typeof useSortable>, "attributes" | "listeners"> & {
  readonly setActivatorNodeRef: (element: HTMLElement | null) => void;
};

const SectionFrameContext = createContext<{
  readonly id: DetailsSectionId;
  readonly drag: DragHandle | null;
} | null>(null);

/** Fold state and drag handle for the section heading, when the section sits in the panel list. */
export function useDetailsSectionFrame() {
  const frame = useContext(SectionFrameContext);
  const folded = useClientSettings((settings) => settings.detailsPanelFoldedSections);
  const updateSettings = useUpdateClientSettings();
  if (frame === null) return null;
  const isFolded = folded.includes(frame.id);
  return {
    id: frame.id,
    drag: frame.drag,
    folded: isFolded,
    toggle: () =>
      void updateSettings({
        detailsPanelFoldedSections: isFolded
          ? folded.filter((id) => id !== frame.id)
          : [...folded, frame.id],
      }),
  };
}

function SortableSection({ id, children }: { id: DetailsSectionId; children: ReactNode }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={isDragging ? "relative z-10 opacity-80" : undefined}
    >
      <SectionFrameContext.Provider
        value={{ id, drag: { attributes, listeners, setActivatorNodeRef } }}
      >
        {children}
      </SectionFrameContext.Provider>
    </div>
  );
}

/** Renders the panel sections in the user's order. Drag a heading, or focus it and use the arrow keys. */
export function DetailsPanelSections({
  sections,
}: {
  sections: ReadonlyArray<{ readonly id: DetailsSectionId; readonly node: ReactNode }>;
}) {
  const saved = useClientSettings((settings) => settings.detailsPanelSectionOrder);
  const updateSettings = useUpdateClientSettings();
  const present = sections.filter((section) => section.node !== null).map((section) => section.id);
  const order = orderDetailsSections(saved, present);
  const byId = new Map(sections.map((section) => [section.id, section.node]));
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const handleDragEnd = (event: DragEndEvent) => {
    if (event.over === null || event.active.id === event.over.id) return;
    const next = arrayMove(
      order,
      order.indexOf(event.active.id as DetailsSectionId),
      order.indexOf(event.over.id as DetailsSectionId),
    );
    // Hidden sections keep their saved place after the visible ones.
    const rest = orderDetailsSections(saved, [...DETAILS_SECTION_IDS]).filter(
      (id) => !next.includes(id),
    );
    void updateSettings({ detailsPanelSectionOrder: [...next, ...rest] });
  };
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis, restrictToParentElement]}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={order} strategy={verticalListSortingStrategy}>
        {order.map((id) => (
          <SortableSection key={id} id={id}>
            {byId.get(id)}
          </SortableSection>
        ))}
      </SortableContext>
    </DndContext>
  );
}
