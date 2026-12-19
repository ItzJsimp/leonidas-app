// A fake OpenAI-compatible model on the local-model port, for dev tests of free-AI features
// (Help answers, Auto-pick skills, Word help). It answers fast with fixed text and logs every call.
// Usage: node scripts/dev-fake-llm.mjs [rules.json]
//   rules.json: [{ "match": "<regex on the prompt>", "reply": "<text>" }]. The first match wins.
//   No rule matches: the reply is FAKE_LLM_REPLY, or "Fake answer.".
// GET /calls returns { calls } so a test can check that a step made no model call.
// Stop Ollama first: both use 127.0.0.1:11434.
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";

const rules = process.argv[2] ? JSON.parse(NodeFS.readFileSync(process.argv[2], "utf8")) : [];
const fallback = process.env.FAKE_LLM_REPLY ?? "Fake answer.";
let calls = 0;

NodeHttp.createServer((req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.url?.endsWith("/models"))
    return res.end(JSON.stringify({ data: [{ id: "fake-model" }] }));
  if (req.url === "/calls") return res.end(JSON.stringify({ calls }));
  let body = "";
  req.on("data", (chunk) => (body += chunk));
  req.on("end", () => {
    let prompt;
    try {
      prompt = String(JSON.parse(body).messages.at(-1).content);
    } catch {
      res.statusCode = 400;
      return res.end("{}");
    }
    calls += 1;
    const reply = rules.find((rule) => new RegExp(rule.match, "i").test(prompt))?.reply ?? fallback;
    console.log(`call ${calls}: ${prompt.split("\n")[0].slice(0, 100)}`);
    res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: reply } }] }));
  });
}).listen(11434, "127.0.0.1", () => console.log("fake model on http://127.0.0.1:11434"));
