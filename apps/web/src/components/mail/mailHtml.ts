import DOMPurify from "dompurify";

/** Nothing loads but pictures and fonts, and no script, form or frame can run. */
const CSP =
  "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src https: data:";

// Mail is written for white paper, so the frame stays light in every app theme.
const PAPER =
  ":root{color-scheme:light}html,body{height:auto!important;min-height:0!important}html{overflow-y:hidden}body{margin:0;padding:12px;background:white;color:black;font:14px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}img{max-width:100%}pre{white-space:pre-wrap}";

const HEAD = `<meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="${CSP}"><style>${PAPER}</style>`;

const HIDDEN = /display\s*:\s*none|(^|;)\s*(width|height)\s*:\s*[01](px)?\s*(;|$)/i;

/** A picture nobody can see only tells the author that the mail was opened. */
const isTracker = (img: Element): boolean =>
  ["0", "1"].includes(img.getAttribute("width") ?? "") ||
  ["0", "1"].includes(img.getAttribute("height") ?? "") ||
  HIDDEN.test(img.getAttribute("style") ?? "");

/** Untrusted mail HTML in, one self-contained document for a sandboxed frame out. */
export function toMailDocument(html: string): string {
  const clean = DOMPurify(window).sanitize(html, {
    WHOLE_DOCUMENT: true,
    FORBID_TAGS: ["base", "button", "form", "input", "link", "meta", "select", "textarea"],
  });
  const doc = new DOMParser().parseFromString(clean, "text/html");
  for (const img of doc.querySelectorAll("img")) {
    const src = img.getAttribute("src") ?? "";
    if (isTracker(img) || !/^(https?:|data:image\/)/i.test(src)) {
      img.remove();
      continue;
    }
    img.setAttribute("src", src.replace(/^http:/i, "https:"));
    img.removeAttribute("srcset");
  }
  for (const link of doc.querySelectorAll("a[href], area[href]")) {
    if (!/^(https?:|mailto:)/i.test(link.getAttribute("href") ?? "")) link.removeAttribute("href");
  }
  doc.head.insertAdjacentHTML("afterbegin", HEAD);
  return `<!doctype html>${doc.documentElement.outerHTML}`;
}
