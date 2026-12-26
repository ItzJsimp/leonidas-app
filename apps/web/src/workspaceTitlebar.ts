/** Clears the button that brings the hidden main column back. */
export const HIDDEN_COLUMN_INSET_CLASS =
  "[[data-column-hidden]_&]:pl-[var(--workspace-titlebar-content-left)]";

export const COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS = `[[data-sidebar-state=collapsed]_&]:pl-[var(--workspace-titlebar-content-left)] max-md:[[data-sidebar-state=expanded]_&]:pl-[var(--workspace-titlebar-content-left)] ${HIDDEN_COLUMN_INSET_CLASS}`;
