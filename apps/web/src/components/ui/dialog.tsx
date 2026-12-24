"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { XIcon } from "lucide-react";
import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import {
  DIALOG_BACKDROP_CLASS,
  DIALOG_MEDIA_BACKDROP_CLASS,
  DIALOG_MEDIA_POPUP_CLASS,
  DIALOG_MOBILE_SHEET_CLASS,
  DIALOG_POPUP_CLASS,
} from "~/components/ui/dialog-styles";
import { ScrollArea } from "~/components/ui/scroll-area";
import { releaseVelocity, sheetOffset, shouldDismissSheet } from "~/components/ui/sheetDrag";
import { usePortalContainer } from "./portal-container";

const Dialog = DialogPrimitive.Root;

const DialogPortal = DialogPrimitive.Portal;

function DialogTrigger(props: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogClose(props: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogBackdrop({
  className,
  variant = "default",
  ...props
}: DialogPrimitive.Backdrop.Props & { variant?: "default" | "media" }) {
  return (
    <DialogPrimitive.Backdrop
      forceRender
      className={cn(
        variant === "media" ? DIALOG_MEDIA_BACKDROP_CLASS : DIALOG_BACKDROP_CLASS,
        className,
      )}
      data-slot="dialog-backdrop"
      {...props}
    />
  );
}

function DialogViewport({ className, ...props }: DialogPrimitive.Viewport.Props) {
  return (
    <DialogPrimitive.Viewport
      className={cn(
        "fixed inset-0 z-50 grid grid-rows-[1fr_auto_1fr] justify-items-center p-4",
        className,
      )}
      data-slot="dialog-viewport"
      {...props}
    />
  );
}

const SHEET_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

/**
 * The pill at the top of a phone sheet. Dragging it moves the sheet with the finger; letting go
 * closes the sheet when it passed 40% of its height or was flicked down, and springs back if not.
 */
function SheetGrabber() {
  const closeRef = useRef<HTMLButtonElement>(null);
  const drag = useRef<{
    startY: number;
    popup: HTMLElement;
    samples: { y: number; t: number }[];
  } | null>(null);

  const move = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current) return;
    current.samples.push({ y: event.clientY, t: event.timeStamp });
    if (current.samples.length > 8) current.samples.shift();
    const offset = sheetOffset(event.clientY - current.startY, current.popup.offsetHeight);
    current.popup.style.transform = `translateY(${offset}px)`;
  };
  const end = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    drag.current = null;
    if (!current) return;
    const offset = sheetOffset(event.clientY - current.startY, current.popup.offsetHeight);
    const height = current.popup.offsetHeight;
    const dismiss = shouldDismissSheet(offset, releaseVelocity(current.samples), height);
    const from = `translateY(${offset}px)`;
    if (dismiss) {
      current.popup
        .animate([{ transform: from }, { transform: `translateY(${height}px)` }], {
          duration: 200,
          easing: SHEET_EASE,
          fill: "forwards",
        })
        .finished.then(
          () => closeRef.current?.click(),
          () => closeRef.current?.click(),
        );
      return;
    }
    current.popup.style.transform = "";
    current.popup.animate([{ transform: from }, { transform: "translateY(0)" }], {
      duration: 300,
      easing: SHEET_EASE,
    });
  };

  return (
    <>
      <DialogPrimitive.Close
        ref={closeRef}
        aria-hidden
        tabIndex={-1}
        className="sr-only"
        data-slot="sheet-grabber-close"
      />
      <div
        aria-hidden
        data-slot="sheet-grabber"
        className="absolute inset-x-0 top-0 z-10 mx-auto flex h-6 w-28 touch-none items-start justify-center pt-2 sm:hidden"
        onPointerDown={(event) => {
          const popup = event.currentTarget.closest<HTMLElement>("[data-slot=dialog-popup]");
          if (!popup) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = {
            startY: event.clientY,
            popup,
            samples: [{ y: event.clientY, t: event.timeStamp }],
          };
        }}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <span className="h-1 w-9 rounded-full bg-muted-foreground/30" />
      </div>
    </>
  );
}

function DialogPopup({
  className,
  children,
  showCloseButton = true,
  bottomStickOnMobile = true,
  variant = "default",
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean;
  bottomStickOnMobile?: boolean;
  variant?: "default" | "media" | "peek";
}) {
  return (
    <DialogPortal container={usePortalContainer()}>
      {/* Media opens from inside other overlays (a composer chip, a popover), so it sits above them. */}
      <DialogBackdrop
        className={variant === "media" ? "z-[60]" : undefined}
        variant={variant === "media" ? "media" : "default"}
      />
      <DialogViewport
        className={cn(
          bottomStickOnMobile && "max-sm:grid-rows-[1fr_auto] max-sm:p-0 max-sm:pt-12",
          variant === "media" &&
            "z-[60] grid-rows-1 place-items-center px-4 pb-6 pt-[calc(var(--native-titlebar-height,0px)+1.5rem)] [-webkit-app-region:no-drag]",
        )}
      >
        <DialogPrimitive.Popup
          className={cn(
            variant === "media" ? DIALOG_MEDIA_POPUP_CLASS : DIALOG_POPUP_CLASS,
            "row-start-2 text-popover-foreground",
            variant === "default" && "max-h-full max-w-lg",
            // The task center peek: a tall card that closes a little faster than it opens.
            variant === "peek" &&
              "h-[min(88dvh,820px)] max-w-[min(940px,calc(100vw-2rem))] overflow-hidden data-ending-style:duration-150 motion-reduce:data-ending-style:scale-100 motion-reduce:data-starting-style:scale-100",
            bottomStickOnMobile && DIALOG_MOBILE_SHEET_CLASS,
            className,
          )}
          data-slot="dialog-popup"
          {...props}
        >
          {bottomStickOnMobile && variant === "default" ? <SheetGrabber /> : null}
          {children}
          {showCloseButton && (
            <DialogPrimitive.Close
              aria-label="Close"
              className="absolute end-2 top-2"
              render={<Button size="icon" variant="ghost" />}
            >
              <XIcon />
            </DialogPrimitive.Close>
          )}
        </DialogPrimitive.Popup>
      </DialogViewport>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2 p-6 in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pb-3 max-sm:pb-4",
        className,
      )}
      data-slot="dialog-header"
      {...props}
    />
  );
}

function DialogFooter({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & {
  variant?: "default" | "bare";
}) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-2 px-6 sm:flex-row sm:justify-end sm:rounded-b-[calc(var(--radius-2xl)-1px)]",
        variant === "default" && "border-t bg-muted/72 py-4",
        variant === "bare" && "py-4",
        className,
      )}
      data-slot="dialog-footer"
      {...props}
    />
  );
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      className={cn("wrap-anywhere font-semibold text-xl leading-none", className)}
      data-slot="dialog-title"
      {...props}
    />
  );
}

function DialogDescription({ className, ...props }: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      className={cn("text-muted-foreground text-sm", className)}
      data-slot="dialog-description"
      {...props}
    />
  );
}

function DialogPanel({
  className,
  scrollFade = true,
  ...props
}: React.ComponentProps<"div"> & { scrollFade?: boolean }) {
  return (
    <ScrollArea scrollFade={scrollFade}>
      <div
        className={cn(
          "space-y-4 p-6 in-[[data-slot=dialog-popup]:has([data-slot=dialog-header])]:pt-1 in-[[data-slot=dialog-popup]:has([data-slot=dialog-footer]:not(.border-t))]:pb-1",
          className,
        )}
        data-slot="dialog-panel"
        {...props}
      />
    </ScrollArea>
  );
}

export {
  Dialog,
  DialogTrigger,
  DialogPortal,
  DialogClose,
  DialogBackdrop,
  DialogBackdrop as DialogOverlay,
  DialogPopup,
  DialogPopup as DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  DialogPanel,
  DialogViewport,
};
