// List the selectors with :has() in the built main CSS. Usage: node hasrules.mjs <css>
import * as NodeFS from "node:fs";
const css = NodeFS.readFileSync(process.argv[2], "utf8");
const sels = new Set();
// crude rule split: selector text before "{" not inside a block value
let depth = 0,
  buf = "";
for (const ch of css) {
  if (ch === "{") {
    if (buf.includes(":has(")) sels.add(buf.trim());
    buf = "";
    depth++;
  } else if (ch === "}") {
    buf = "";
    depth--;
  } else if (ch === ";") buf = "";
  else buf += ch;
}
for (const s of sels) console.log(s.replace(/\s+/g, " ").slice(0, 260));
