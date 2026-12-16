/**
 * Turns one Gmail payload into the two bodies Leonidas uses: the author's HTML for the Mail tab and
 * readable text for agents and for mail that has no HTML. Both are untrusted data.
 */

type Json = Record<string, unknown>;

const obj = (value: unknown): Json =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** Reads the base64url data of one attachment. Gmail moves large parts out of the message. */
export type LoadAttachment = (attachmentId: string) => Promise<string>;

/** Inline pictures past this total stay unloaded, so one mail cannot fill memory. */
const MAX_INLINE_BYTES = 8_000_000;

const partHeader = (part: Json, name: string): string => {
  for (const raw of arr(part.headers)) {
    const header = obj(raw);
    if (typeof header.name === "string" && header.name.toLowerCase() === name) {
      return typeof header.value === "string" ? header.value : "";
    }
  }
  return "";
};

const partData = async (part: Json, load: LoadAttachment): Promise<Buffer> => {
  const body = obj(part.body);
  if (typeof body.data === "string") return Buffer.from(body.data, "base64url");
  if (typeof body.attachmentId !== "string") return Buffer.alloc(0);
  return Buffer.from(await load(body.attachmentId), "base64url");
};

const partText = async (part: Json | undefined, load: LoadAttachment): Promise<string> => {
  if (!part) return "";
  const bytes = await partData(part, load);
  const charset = /charset="?([^";\s]+)/i.exec(partHeader(part, "content-type"))?.[1] ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return bytes.toString("utf8");
  }
};

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  bull: "•",
  copy: "©",
  gt: ">",
  hellip: "…",
  ldquo: "“",
  lsquo: "‘",
  lt: "<",
  mdash: "\u2014",
  middot: "·",
  nbsp: " ",
  ndash: "–",
  quot: '"',
  rdquo: "”",
  reg: "®",
  rsquo: "’",
  trade: "™",
  zwj: "",
  zwnj: "",
};

const decodeEntities = (text: string): string =>
  text.replaceAll(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] !== "#") return NAMED_ENTITIES[name.toLowerCase()] ?? whole;
    const hex = name[1] === "x" || name[1] === "X";
    const code = Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

/** Decodes entities, drops invisible padding and keeps at most one blank line in a row. */
export const tidyText = (text: string): string =>
  decodeEntities(text)
    .replaceAll(/͏|­|​|‌|‍|‎|‏|⁠|﻿/g, "")
    .replaceAll(/\r\n?/g, "\n")
    .replaceAll(/[^\S\n]+/g, " ")
    .replaceAll(/ ?\n ?/g, "\n")
    .replaceAll(/\n{3,}/g, "\n\n")
    .trim();

const htmlToText = (html: string): string =>
  tidyText(
    html
      .replaceAll(/<!--[\s\S]*?-->/g, "")
      .replaceAll(/<(head|script|style)\b[\s\S]*?<\/\1>/gi, "")
      .replaceAll(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n")
      .replaceAll(/<[^>]+>/g, ""),
  );

export const readBody = async (
  payload: Json,
  load: LoadAttachment,
): Promise<{ readonly text: string; readonly html: string }> => {
  let plainPart: Json | undefined;
  let htmlPart: Json | undefined;
  const inline = new Map<string, Json>();

  const walk = (part: Json): void => {
    const mime = typeof part.mimeType === "string" ? part.mimeType : "";
    const isFile = typeof part.filename === "string" && part.filename !== "";
    const contentId = partHeader(part, "content-id").replaceAll(/^<|>$/g, "");
    if (contentId && mime.startsWith("image/")) inline.set(contentId, part);
    if (!isFile && mime === "text/plain") plainPart ??= part;
    if (!isFile && mime === "text/html") htmlPart ??= part;
    for (const child of arr(part.parts)) walk(obj(child));
  };
  walk(payload);

  let html = await partText(htmlPart, load);
  const pictures = new Map<string, string>();
  let used = 0;
  for (const [, id] of html.matchAll(/cid:([^"'\s)>]+)/gi)) {
    const part = inline.get(id!);
    if (!part || pictures.has(id!)) continue;
    const size = Number(obj(part.body).size) || 0;
    if (used + size > MAX_INLINE_BYTES) continue;
    used += size;
    const bytes = await partData(part, load);
    pictures.set(id!, `data:${String(part.mimeType)};base64,${bytes.toString("base64")}`);
  }
  if (pictures.size > 0) {
    html = html.replaceAll(/cid:([^"'\s)>]+)/gi, (whole, id: string) => pictures.get(id) ?? whole);
  }

  const plain = tidyText(await partText(plainPart, load));
  // Some mailers ship a broken text part that holds only the word "undefined".
  const broken = plain === "" || /^(undefined|null)$/i.test(plain);
  return { text: broken ? htmlToText(html) : plain, html };
};
