import { ImageOffIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { observeResize } from "~/lib/observeResize";
import { ensureLocalApi } from "~/localApi";

import { splitLinks } from "./mail.logic";
import { toMailDocument } from "./mailHtml";

const openLink = (url: string) => void ensureLocalApi().shell.openExternal(url);

/**
 * The HTML sits in a frame that may not run scripts. It shares the origin only so this side can
 * size it and take over link clicks.
 */
function HtmlBody({ html }: { readonly html: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const stopObserving = useRef<(() => void) | null>(null);
  const [height, setHeight] = useState(160);
  // Per message and not saved: the sender sees the reader's address once pictures load.
  const [showPictures, setShowPictures] = useState(false);
  const { document: srcDoc, hasRemote } = toMailDocument(html, showPictures);

  useEffect(() => () => stopObserving.current?.(), []);

  const onLoad = () => {
    const element = frame.current;
    const doc = element?.contentDocument;
    if (!element || !doc?.body) return;
    const fit = () => {
      // Wide newsletters shrink to the pane instead of scrolling sideways.
      doc.body.style.zoom = "";
      const wide = doc.documentElement.scrollWidth;
      if (wide > element.clientWidth) doc.body.style.zoom = String(element.clientWidth / wide);
      const border = element.offsetHeight - element.clientHeight;
      setHeight(Math.ceil(doc.documentElement.getBoundingClientRect().height) + border);
    };
    doc.addEventListener("load", fit, true);
    doc.addEventListener("click", (event) => {
      const link = (event.target as Element).closest?.("a[href], area[href]");
      if (!link) return;
      event.preventDefault();
      openLink(link.getAttribute("href")!);
    });
    stopObserving.current?.();
    stopObserving.current = observeResize(element, fit);
    fit();
  };

  return (
    <div className="flex flex-col gap-2">
      {hasRemote && !showPictures ? (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-1.5 text-sm text-muted-foreground">
          <ImageOffIcon aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 flex-1">
            Pictures are hidden so the sender cannot track you.
          </span>
          <Button
            variant="ghost-muted"
            size="compact"
            className="max-md:h-11"
            onClick={() => setShowPictures(true)}
          >
            Show pictures
          </Button>
        </div>
      ) : null}
      <iframe
        ref={frame}
        title="Message"
        sandbox="allow-same-origin"
        referrerPolicy="no-referrer"
        srcDoc={srcDoc}
        onLoad={onLoad}
        style={{ height }}
        className="w-full rounded-lg border border-border bg-white"
      />
    </div>
  );
}

function TextBody({ text }: { readonly text: string }) {
  return (
    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
      {splitLinks(text).map((part) =>
        part.href ? (
          <Tooltip key={part.at}>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={() => openLink(part.href!)}
                  className="text-state-text underline underline-offset-2"
                />
              }
            >
              {part.text}
            </TooltipTrigger>
            <TooltipPopup>{part.href}</TooltipPopup>
          </Tooltip>
        ) : (
          part.text
        ),
      )}
    </p>
  );
}

/** One message body: the sender's layout when there is HTML, readable text when there is not. */
export function MailBody(props: { readonly html: string | undefined; readonly text: string }) {
  return props.html ? <HtmlBody html={props.html} /> : <TextBody text={props.text} />;
}
