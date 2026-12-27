// A stand-in `codex` binary for browser end-to-end tests. It answers the status probe and
// replays a recorded app-server transcript, so a turn gets a real, fixed reply.
// shortcut: replies by request method, not by strict order; enough for one turn per thread.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeReadline from "node:readline";

if (process.argv.includes("--version")) {
  process.stdout.write("codex-cli 0.156.1\n");
  process.exit(0);
}

const transcript = NodeFS.readFileSync(process.env.LEONIDAS_E2E_CODEX_TRANSCRIPT, "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));

// Frames the recorded app-server sent after each request, keyed by the request method.
const repliesByMethod = new Map();
let current = null;
for (const record of transcript) {
  if (record.type === "expect_outbound" && record.frame.id !== undefined) {
    current = { requestId: record.frame.id, frames: [] };
    repliesByMethod.set(record.frame.method, current);
  } else if (record.type === "expect_outbound") {
    current = null;
  } else if (record.type === "emit_inbound" && current !== null) {
    current.frames.push(record.frame);
  }
}

const model = (id, isDefault) => ({
  id,
  model: id,
  displayName: id,
  description: "",
  hidden: false,
  isDefault,
  defaultReasoningEffort: "medium",
  supportedReasoningEfforts: [{ reasoningEffort: "medium", description: "" }],
  serviceTiers: [],
});
// Every chat runs its own process, so each gets its own native thread.
const RECORDED_THREAD = repliesByMethod
  .get("thread/start")
  .frames.find((frame) => frame.result !== undefined).result.thread.id;
const probeResults = {
  initialize: {
    userAgent: "codex/0.156.1",
    codexHome: process.env.CODEX_HOME ?? "",
    platformFamily: "unix",
    platformOs: "linux",
  },
  "account/read": {
    account: { type: "chatgpt", email: "e2e@example.com", planType: "plus" },
    requiresOpenaiAuth: false,
  },
  "skills/list": { data: [] },
  "model/list": { data: [model("gpt-6-luna", true)], nextCursor: null },
};

const write = (frame) => process.stdout.write(`${JSON.stringify(frame)}\n`);

// Scripted turns, so a test can watch real helpers ask. The Project chat's message
// "Start helpers: run ls; ask color" starts one helper for each part through the app's own MCP
// tool. A helper told `Goal: run <command>` asks for permission, and one told `Goal: ask <topic>`
// asks a question. Each then reports the answer that reached it. `Goal: interview <topic>` asks
// three questions with full reasoning, and reports every answer it got.
const session = { thread: NodeCrypto.randomUUID(), mcp: null, steer: null };
const waiting = new Map();
let requests = 0;

const ask = (method, params) =>
  new Promise((resolve) => {
    const id = `e2e-${++requests}`;
    waiting.set(id, resolve);
    write({ id, method, params });
  });

async function delegate(part) {
  const headers = {
    ...session.mcp.http_headers,
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  const call = (body) =>
    fetch(session.mcp.url, {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", ...body }),
    });
  const hello = await call({
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "e2e", version: "1" },
    },
  });
  await hello.text();
  const mcpSession = hello.headers.get("mcp-session-id");
  if (mcpSession !== null) headers["mcp-session-id"] = mcpSession;
  await (await call({ method: "notifications/initialized" })).text();
  const task = `Goal: ${part}\nContext: e2e.\nLimits: None.\nDone when: it reported.`;
  const started = await call({
    id: 2,
    method: "tools/call",
    params: {
      name: "leo_delegate_task",
      arguments: { task, title: `Helper to ${part}`, userRequested: true },
    },
  });
  await started.text();
}

const INTERVIEW = [
  {
    id: "layout",
    header: "Layout",
    question: "Which layout should the chat options use?",
    options: [
      {
        label: "A: Row under the box (Recommended)",
        description:
          "Why: all four settings show at once. Wins when: you change these settings often.",
      },
      {
        label: "B: In the plus menu",
        description:
          "Why: one button fewer, beside the attachments. Wins when: you rarely change them.",
      },
      {
        label: "C: Choose in place",
        description:
          "Why: one tap changes a setting, with no menu. Wins when: you mostly change access.",
      },
    ],
  },
  ...["Icons", "Motion"].map((header) => ({
    id: header.toLowerCase(),
    header,
    question: `How should ${header.toLowerCase()} look?`,
    options: ["Quiet", "Bold"].map((label) => ({
      label,
      description: `Why: ${label.toLowerCase()} fits. Wins when: you like ${label.toLowerCase()}.`,
    })),
  })),
];

async function scriptedReply(prompt, threadId, turnId) {
  const goal = /^Goal: (run|ask|interview) (.+)$/m.exec(prompt);
  const at = {
    threadId,
    turnId,
    itemId: `item-${NodeCrypto.randomUUID()}`,
    startedAtMs: Date.now(),
  };
  if (goal?.[1] === "run") {
    const { decision } = await ask("item/commandExecution/requestApproval", {
      ...at,
      command: goal[2],
      reason: "The task needs it",
    });
    return `Helper heard ${decision} for ${goal[2]}`;
  }
  if (goal?.[1] === "interview") {
    const steered = new Promise((resolve) => (session.steer = resolve));
    const { answers } = await ask("item/tool/requestUserInput", {
      ...at,
      isBlocking: true,
      questions: INTERVIEW,
    });
    const all = Object.values(answers).flatMap((entry) => entry.answers);
    // A message that skips the card arrives right after the answer.
    const message = all[0]?.startsWith("Skipped:") ? await steered : null;
    return `Interview ${goal[2]} heard ${all.join(" | ")}${message === null ? "" : ` then ${message}`}`;
  }
  if (goal?.[1] === "ask") {
    const question = `Which ${goal[2]}?`;
    const options = ["Blue", "Green"].map((label) => ({ label, description: `Use ${label}.` }));
    const { answers } = await ask("item/tool/requestUserInput", {
      ...at,
      isBlocking: true,
      questions: [{ id: "pick", header: goal[2], question, options }],
    });
    return `Helper heard ${answers.pick?.answers.join(", ")} for ${goal[2]}`;
  }
  const parts = /^Start helpers: (.+)$/m.exec(prompt)?.[1].split("; ") ?? [];
  for (const part of parts) await delegate(part);
  return `Started ${parts.length} helpers`;
}

async function scriptedTurn(id, params, prompt) {
  const { threadId } = params;
  const turn = { id: NodeCrypto.randomUUID(), items: [], itemsView: "notLoaded", error: null };
  write({ id, result: { turn: { ...turn, status: "inProgress" } } });
  write({ method: "turn/started", params: { threadId, turn: { ...turn, status: "inProgress" } } });
  const text = await scriptedReply(prompt, threadId, turn.id);
  const item = {
    type: "agentMessage",
    id: `msg-${NodeCrypto.randomUUID()}`,
    text,
    phase: "final_answer",
  };
  const on = { threadId, turnId: turn.id, item };
  write({ method: "item/started", params: { ...on, startedAtMs: Date.now() } });
  write({ method: "item/completed", params: { ...on, completedAtMs: Date.now() } });
  write({ method: "turn/completed", params: { threadId, turn: { ...turn, status: "completed" } } });
}

NodeReadline.createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params, result } = JSON.parse(line);
  if (id === undefined) return;
  if (method === undefined) {
    waiting.get(id)?.(result);
    waiting.delete(id);
    return;
  }
  if (method === "thread/start") session.mcp = params.config?.mcp_servers?.leonidas ?? null;
  const prompt = (params?.input ?? []).map((part) => part.text ?? "").join("\n");
  if (method === "turn/start" && /^(Start helpers|Goal): /m.test(prompt)) {
    void scriptedTurn(id, params, prompt);
    return;
  }
  if (method === "turn/steer" && session.steer !== null) {
    write({ id, result: { turnId: params.expectedTurnId } });
    session.steer(prompt);
    return;
  }
  const recorded = repliesByMethod.get(method);
  if (recorded !== undefined && method !== "initialize") {
    const workspace = JSON.stringify(params?.cwd ?? process.cwd());
    for (const frame of recorded.frames) {
      const text = JSON.stringify(frame)
        .replaceAll('"<workspace>"', workspace)
        .replaceAll(RECORDED_THREAD, session.thread);
      const out = JSON.parse(text);
      write(out.id === recorded.requestId ? { ...out, id } : out);
    }
  } else if (method === "feedback/upload") {
    write({ id, result: { threadId: params.threadId } });
  } else if (method in probeResults) {
    write({ id, result: probeResults[method] });
  } else {
    write({ id, error: { code: -32601, message: `unsupported in e2e fake: ${method}` } });
  }
});
