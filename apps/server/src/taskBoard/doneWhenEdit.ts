/** One edit to a card's `## Done when` list. Items are numbered from 1 in file order. */
export type GateEdit =
  | { readonly op: "add"; readonly text: string }
  | { readonly op: "edit"; readonly item: number; readonly text: string }
  | { readonly op: "remove"; readonly item: number }
  | { readonly op: "move"; readonly item: number; readonly to: number };

const HEADING = /^##[ \t]+Done when[ \t]*\r?$/im;
const ITEM = /^([ \t]*[-*][ \t]+\[)([ xX])(\][ \t]*)(.*?)(\r?)$/;
const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

/**
 * Applies edits to the `## Done when` section of a card body, in order. A new item is unticked and
 * goes after the last one; the section is created before `## Activity` (or at the end) when the
 * card has none. A move or remove keeps the ticks with their items. Throws `checklist_item` for an
 * item number the list lacks, and returns the activity words for what changed.
 */
export function editDoneWhen(
  body: string,
  edits: ReadonlyArray<GateEdit>,
  eol = "\n",
): { body: string; summary: string[] } {
  const heading = HEADING.exec(body);
  let start = heading ? heading.index + heading[0].length : -1;
  let end = body.length;
  if (heading) {
    const next = /^#{1,2}[ \t]/gm;
    next.lastIndex = start;
    end = next.exec(body)?.index ?? body.length;
  }
  const lines = heading ? body.slice(start, end).split(/(?<=\n)/) : [];
  const items = lines.flatMap((line, at) => {
    const m = ITEM.exec(line.replace(/\n$/, ""));
    return m ? [{ at, done: m[2] !== " ", text: m[4]!, open: m[1]!, close: m[3]! }] : [];
  });
  const rows = items.map((item) => ({ done: item.done, text: item.text }));
  const summary: string[] = [];
  const pick = (item: number) => {
    if (!Number.isInteger(item) || item < 1 || item > rows.length) {
      throw new Error(`checklist_item: the card has ${rows.length} Done when items`);
    }
    return item - 1;
  };
  for (const edit of edits) {
    if (edit.op === "add") {
      const text = oneLine(edit.text);
      if (text) {
        rows.push({ done: false, text });
        summary.push(`added gate ${rows.length}`);
      }
    } else if (edit.op === "edit") {
      const text = oneLine(edit.text);
      const row = rows[pick(edit.item)]!;
      if (text && text !== row.text) {
        row.text = text;
        summary.push(`edited gate ${edit.item}`);
      }
    } else if (edit.op === "remove") {
      rows.splice(pick(edit.item), 1);
      summary.push(`removed gate ${edit.item}`);
    } else {
      const from = pick(edit.item);
      const to = pick(edit.to);
      if (from !== to) {
        rows.splice(to, 0, ...rows.splice(from, 1));
        summary.push(`moved gate ${edit.item} to ${edit.to}`);
      }
    }
  }
  if (summary.length === 0) return { body, summary };

  const render = (row: { done: boolean; text: string }, shape?: (typeof items)[number]) =>
    `${shape?.open ?? "- ["}${row.done ? "x" : " "}${shape?.close ?? "] "}${row.text}${eol}`;
  if (!heading) {
    const section = `## Done when${eol}${rows.map((row) => render(row)).join("")}${eol}`;
    const activity = /^##[ \t]+Activity[ \t]*\r?$/im.exec(body);
    const at = activity ? activity.index : body.length;
    const lead = at > 0 && !body.slice(0, at).endsWith(`${eol}${eol}`) ? eol : "";
    return { body: body.slice(0, at) + lead + section + body.slice(at), summary };
  }
  // Rewrite each item line in place (keeping its bullet style); extra items follow the last one.
  const out = [...lines];
  items.forEach((item, i) => {
    out[item.at] = i < rows.length ? render(rows[i]!, item) : "";
  });
  const kept = out.filter((line) => line !== "");
  const lastItem = kept.findLastIndex((line) => ITEM.test(line.replace(/\n$/, "")));
  const extra = rows.slice(items.length).map((row) => render(row, items[0]));
  if (lastItem >= 0) kept.splice(lastItem + 1, 0, ...extra);
  else kept.push(...(kept.length === 0 ? [eol] : []), ...extra);
  start = heading.index + heading[0].length;
  return { body: body.slice(0, start) + kept.join("") + body.slice(end), summary };
}
