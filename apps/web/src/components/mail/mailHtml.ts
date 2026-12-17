import DOMPurify from "dompurify";

/** No script, form or frame can run. Remote pictures and fonts load only when the reader allows them. */
const policy = (remote: boolean): string =>
  `default-src 'none'; img-src ${remote ? "https: " : ""}data:; style-src 'unsafe-inline'; font-src ${remote ? "https: " : ""}data:`;

// Mail is written for white paper, so the frame stays light in every app theme.
const PAPER =
  ":root{color-scheme:light}html,body{height:auto!important;min-height:0!important}html{overflow-y:hidden}body{margin:0;padding:12px;background:white;color:black;font:14px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}img{max-width:100%}pre{white-space:pre-wrap}";

const head = (remote: boolean): string =>
  `<meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="${policy(remote)}"><style>${PAPER}</style>`;

const HIDDEN = /display\s*:\s*none|(^|;)\s*(width|height)\s*:\s*[01](px)?\s*(;|$)/i;

/** A picture nobody can see only tells the author that the mail was opened. */
const isTracker = (img: Element): boolean =>
  ["0", "1"].includes(img.getAttribute("width") ?? "") ||
  ["0", "1"].includes(img.getAttribute("height") ?? "") ||
  HIDDEN.test(img.getAttribute("style") ?? "");

// A picture or font in a style rule loads from the sender too.
const STYLE_URL = /url\(\s*['"]?(https?:)?\/\//i;

/** The words a reader sees in a mail's HTML, one line per block. For quoting in a reply. */
export function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const hidden of doc.querySelectorAll("script, style, head, title")) hidden.remove();
  for (const cell of doc.querySelectorAll("td, th")) cell.after(" ");
  for (const block of doc.querySelectorAll("br, p, div, tr, li, h1, h2, h3, h4, h5, h6")) {
    block.after("\n");
  }
  return (doc.body.textContent ?? "")
    .replaceAll(/[ \t\u00a0]+/g, " ")
    .replaceAll(/ ?\n ?/g, "\n")
    .replaceAll(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Untrusted mail HTML in, one self-contained document for a sandboxed frame out. Remote pictures
 * stay blocked unless `showPictures` is set, and `hasRemote` says whether the sender sent any.
 */
export function toMailDocument(
  html: string,
  showPictures = false,
): { readonly document: string; readonly hasRemote: boolean } {
  const clean = DOMPurify(window).sanitize(html, {
    WHOLE_DOCUMENT: true,
    FORBID_TAGS: ["base", "button", "form", "input", "link", "meta", "select", "textarea"],
  });
  const doc = new DOMParser().parseFromString(clean, "text/html");
  let hasRemote = STYLE_URL.test(clean);
  for (const img of doc.querySelectorAll("img")) {
    const src = img.getAttribute("src") ?? "";
    if (isTracker(img) || !/^(https?:|data:image\/)/i.test(src)) {
      img.remove();
      continue;
    }
    img.removeAttribute("srcset");
    if (/^data:/i.test(src)) continue;
    hasRemote = true;
    if (showPictures) img.setAttribute("src", src.replace(/^http:/i, "https:"));
    else img.removeAttribute("src");
  }
  for (const link of doc.querySelectorAll("a[href], area[href]")) {
    if (!/^(https?:|mailto:)/i.test(link.getAttribute("href") ?? "")) link.removeAttribute("href");
  }
  doc.head.insertAdjacentHTML("afterbegin", head(showPictures));
  return { document: `<!doctype html>${doc.documentElement.outerHTML}`, hasRemote };
}
