import type { ImageCatalogModel } from "@t3tools/contracts";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";
import { Badge } from "../ui/badge";
import { fitView, licenceView } from "./catalog.logic";

type Tone = "success" | "warning" | "error" | "info" | "kind" | "outline";

const TONE_VARIANT = {
  success: "solid-success",
  warning: "solid-warning",
  error: "destructive",
  info: "solid-info",
  kind: "solid-kind",
  outline: "outline",
} as const;

/** Solid status chip from the Doop Badge: filled colour, 20 px high, 11 px text. */
export function SolidBadge(props: { readonly tone: Tone; readonly children: ReactNode }) {
  return (
    <Badge variant={TONE_VARIANT[props.tone]} size="chip">
      {props.children}
    </Badge>
  );
}

export function FitBadge(props: { readonly model: Pick<ImageCatalogModel, "fit"> }) {
  const view = fitView(props.model.fit);
  return <SolidBadge tone={view.variant}>{view.label}</SolidBadge>;
}

export function LicenceBadge(props: {
  readonly model: Pick<ImageCatalogModel, "commercialUse" | "licenceName" | "licenceVerifiedOn">;
}) {
  const view = licenceView(props.model);
  return <SolidBadge tone={view.variant}>{view.label}</SolidBadge>;
}

export function StateBadge(props: {
  readonly model: Pick<ImageCatalogModel, "state" | "installProgress" | "cloud">;
}) {
  const { model } = props;
  switch (model.state) {
    case "ready":
      return <SolidBadge tone="success">Ready</SolidBadge>;
    case "broken":
      return <SolidBadge tone="error">Install failed</SolidBadge>;
    case "not-installed":
      return (
        <SolidBadge tone="outline">{model.cloud ? "Needs a key" : "Not installed"}</SolidBadge>
      );
    case "installing":
      return (
        <SolidBadge tone="info">
          Installing {Math.round((model.installProgress ?? 0) * 100)}%
        </SolidBadge>
      );
  }
}

/** Visible help under a control. Works on touch, unlike a tooltip. */
export function HelpText(props: {
  readonly children: ReactNode;
  readonly className?: string;
  readonly id?: string;
}) {
  return (
    <p id={props.id} className={cn("text-xs text-muted-foreground", props.className)}>
      {props.children}
    </p>
  );
}

/** Marks a figure that nobody checked yet. */
export function Unverified() {
  return (
    <span className="text-2xs font-medium text-warning-foreground uppercase tracking-wide">
      Not verified
    </span>
  );
}
