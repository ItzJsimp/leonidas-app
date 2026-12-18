/**
 * Word help starter list. Each entry is one hard word, the lowest reader level that still needs it,
 * a plain meaning and one example. `wordHelp.logic.test.ts` checks length and that no meaning uses
 * another listed word.
 *
 * Levels: "new" words only a new reader needs, "learning" for AI basics, "pro" for advanced terms.
 */
import { AI_WORDS } from "./words.ai";
import { TECH_WORDS } from "./words.tech";

export type WordLevel = "new" | "learning" | "pro";

export interface WordEntry {
  readonly id: string;
  readonly term: string;
  /** Other spellings. A plural "s" or "es" matches without a form. All-caps forms match case-exactly. */
  readonly forms?: readonly string[];
  readonly level: WordLevel;
  readonly plain: string;
  readonly example: string;
}

const CORE_WORDS: readonly WordEntry[] = [
  // New
  {
    id: "terminal",
    term: "terminal",
    level: "new",
    plain: "A window where you type text orders to the computer instead of clicking.",
    example: "Open the terminal and type the install line I gave you.",
  },
  {
    id: "command-line",
    term: "command line",
    forms: ["CLI", "command-line"],
    level: "new",
    plain: "Using a program by typing text orders instead of clicking buttons.",
    example: "The tool has no window, so you start it from the command line.",
  },
  {
    id: "repository",
    term: "repository",
    forms: ["repositories", "repo"],
    level: "new",
    plain: "A project folder that keeps every saved version of its files.",
    example: "I cloned the repository so we can work on a copy here.",
  },
  {
    id: "commit",
    term: "commit",
    forms: ["committed"],
    level: "new",
    plain: "A saved snapshot of your project files, with a short note about what changed.",
    example: "I made a commit called 'fix the login button'.",
  },
  {
    id: "branch",
    term: "branch",
    level: "new",
    plain: "A separate line of work in a project, so changes stay apart until you join them.",
    example: "I made a new branch for the dark mode work.",
  },
  {
    id: "git",
    term: "Git",
    level: "new",
    plain: "A free tool that records every change to project files so you can go back.",
    example: "Git shows that this file changed yesterday.",
  },
  {
    id: "server",
    term: "server",
    level: "new",
    plain: "A computer or program that waits for requests and sends back answers.",
    example: "Start the server, then open the page in your browser.",
  },
  {
    id: "database",
    term: "database",
    level: "new",
    plain: "An organized store of information that a program can search and change quickly.",
    example: "Your saved notes live in a database on this computer.",
  },
  {
    id: "api",
    term: "API",
    level: "new",
    plain: "A set of rules that lets one program ask another program for data or actions.",
    example: "The weather app gets today's forecast from a weather API.",
  },
  {
    id: "bug",
    term: "bug",
    level: "new",
    plain: "A mistake in a program that makes it do the wrong thing.",
    example: "There is a bug: the save button does nothing.",
  },
  {
    id: "deploy",
    term: "deploy",
    forms: ["deployed", "deploying", "deployment"],
    level: "new",
    plain: "To put a new version of a program online so people can use it.",
    example: "After the tests pass, we deploy the site.",
  },
  {
    id: "config",
    term: "config",
    forms: ["configuration", "config file"],
    level: "new",
    plain: "Settings saved in a file that tell a program how to behave.",
    example: "Change the port number in the config.",
  },
  {
    id: "script",
    term: "script",
    level: "new",
    plain: "A short program file that runs a list of steps for you.",
    example: "This script backs up your photos every night.",
  },
  {
    id: "dependency",
    term: "dependency",
    forms: ["dependencies"],
    level: "new",
    plain: "Someone else's code that your project needs in order to work.",
    example: "The app needs one new dependency to read PDF files.",
  },
  {
    id: "framework",
    term: "framework",
    level: "new",
    plain: "A ready-made base of code that you build your app on top of.",
    example: "This site uses the React framework.",
  },
  {
    id: "url",
    term: "URL",
    level: "new",
    plain: "A web address, like the text at the top of your browser.",
    example: "Paste the URL of the page you want me to read.",
  },
  {
    id: "json",
    term: "JSON",
    level: "new",
    plain: "A plain text format for data, made of names and values in curly brackets.",
    example: 'The settings file is JSON: {"theme": "dark"}.',
  },
  {
    id: "cache",
    term: "cache",
    forms: ["cached"],
    level: "new",
    plain: "A saved copy of data kept close by, so the next load is faster.",
    example: "Clear the cache if the page still shows the old picture.",
  },
  {
    id: "localhost",
    term: "localhost",
    level: "new",
    plain: "A web address that points back to your own computer.",
    example: "Open localhost:3000 to see the app running on your machine.",
  },
  {
    id: "open-source",
    term: "open source",
    forms: ["open-source"],
    level: "new",
    plain: "Software whose code anyone can read, use and change for free.",
    example: "Leonidas is open source, so you can read how it works.",
  },
  // Learning
  {
    id: "prompt",
    term: "prompt",
    level: "learning",
    plain: "The message you write to tell an AI what you want.",
    example: "A clear prompt says the goal, the limits and the format you want back.",
  },
  {
    id: "token",
    term: "token",
    level: "learning",
    plain: "A small piece of text, about three quarters of a word, that AI reads and counts.",
    example: "This long file uses about 20,000 tokens.",
  },
  {
    id: "context-window",
    term: "context window",
    level: "learning",
    plain: "How much text an AI can keep in mind at once.",
    example: "The chat got too long for the context window, so the AI forgot the start.",
  },
  {
    id: "llm",
    term: "LLM",
    forms: ["large language model"],
    level: "learning",
    plain:
      "Large language model: an AI trained on huge amounts of text to predict and write words.",
    example: "Claude and GPT are both LLMs.",
  },
  {
    id: "ai-model",
    term: "AI model",
    level: "learning",
    plain: "The trained AI brain that writes the replies, for example Claude or GPT.",
    example: "Pick a faster AI model for quick questions.",
  },
  {
    id: "hallucination",
    term: "hallucination",
    forms: ["hallucinate", "hallucinated", "hallucinating"],
    level: "learning",
    plain: "When an AI states something false as if it were true.",
    example: "The link it gave does not exist: that was a hallucination.",
  },
  {
    id: "agent",
    term: "agent",
    forms: ["AI agent", "agentic"],
    level: "learning",
    plain:
      "An AI that can take actions on its own, like reading files or running tools, to finish a task.",
    example: "The agent opened the folder, fixed the file and ran the check.",
  },
  {
    id: "subagent",
    term: "subagent",
    forms: ["sub-agent"],
    level: "learning",
    plain: "A second AI that the main AI sends to do one part of the job.",
    example: "I sent a subagent to search the docs while I fix the code.",
  },
  {
    id: "mcp",
    term: "MCP",
    forms: ["Model Context Protocol"],
    level: "learning",
    plain:
      "Model Context Protocol: a standard way to plug extra tools, like a browser or calendar, into an AI.",
    example: "Add the calendar MCP server so the AI can read your events.",
  },
  {
    id: "system-prompt",
    term: "system prompt",
    level: "learning",
    plain: "Hidden starting instructions that shape how an AI behaves in every reply.",
    example: "The system prompt tells the AI to answer in short bullets.",
  },
  {
    id: "fine-tuning",
    term: "fine-tuning",
    forms: ["fine-tune", "fine-tuned", "fine tuning"],
    level: "learning",
    plain: "Extra training that teaches an existing AI a special skill or style.",
    example: "Fine-tuning made the model write in the company's voice.",
  },
  {
    id: "worktree",
    term: "worktree",
    level: "learning",
    plain: "A second copy of a project folder, so an AI can work without touching your main files.",
    example: "The helper works in a worktree, so your files stay safe.",
  },
  {
    id: "pull-request",
    term: "pull request",
    forms: ["PR"],
    level: "learning",
    plain: "A request to add your changes into the main project, so others can check them first.",
    example: "I opened a pull request with the fix for you to review.",
  },
  {
    id: "merge",
    term: "merge",
    forms: ["merged", "merging"],
    level: "learning",
    plain: "To join changes from one line of work into another.",
    example: "After review, merge the fix into main.",
  },
  {
    id: "refactor",
    term: "refactor",
    forms: ["refactored", "refactoring"],
    level: "learning",
    plain: "To rewrite code so it is cleaner, without changing what it does.",
    example: "I will refactor this long function into three small ones.",
  },
  {
    id: "lint",
    term: "lint",
    forms: ["linter", "linting"],
    level: "learning",
    plain: "A tool that checks code for small mistakes and style problems.",
    example: "The lint check found an unused variable.",
  },
  {
    id: "type-check",
    term: "type check",
    forms: ["typecheck", "type-check", "type checking"],
    level: "learning",
    plain: "A check that every value in the code is the right kind, like text or number.",
    example: "The type check failed: a number was passed where text was expected.",
  },
  {
    id: "environment-variable",
    term: "environment variable",
    forms: ["env var"],
    level: "learning",
    plain: "A named setting stored outside the code, such as a secret key.",
    example: "Put your key in an environment variable, not in the file.",
  },
  {
    id: "api-key",
    term: "API key",
    level: "learning",
    plain: "A secret password that lets a program use a paid or private service.",
    example: "Paste your API key in Settings. Never share it in chat.",
  },
  {
    id: "endpoint",
    term: "endpoint",
    level: "learning",
    plain: "One web address that a program calls to get one kind of data or action.",
    example: "The /users endpoint returns the list of accounts.",
  },
  {
    id: "markdown",
    term: "markdown",
    level: "learning",
    plain: "A simple way to format text with symbols, like # for a heading and ** for bold.",
    example: "This reply is written in markdown, so the headings show up bold.",
  },
  {
    id: "regex",
    term: "regex",
    forms: ["regular expression", "regexes"],
    level: "learning",
    plain: "A short pattern that finds text, like every email address in a file.",
    example: "A regex can find every phone number on the page.",
  },
  {
    id: "diff",
    term: "diff",
    level: "learning",
    plain: "A view that shows what changed between two versions of a file.",
    example: "Open the diff to see the three lines I changed.",
  },
  {
    id: "stack-trace",
    term: "stack trace",
    level: "learning",
    plain: "The list of steps a program was on when it crashed, used to find the cause.",
    example: "Paste the stack trace so I can see where it broke.",
  },
  // Pro
  {
    id: "rag",
    term: "RAG",
    forms: ["retrieval-augmented generation"],
    level: "pro",
    plain:
      "Retrieval-augmented generation: the AI looks up your documents first, then answers using them.",
    example: "With RAG, the bot answers from your help pages, not from memory.",
  },
  {
    id: "embedding",
    term: "embedding",
    level: "pro",
    plain:
      "A list of numbers that captures what a piece of text means, so similar texts can be found.",
    example: "We store an embedding for each note to find related notes.",
  },
  {
    id: "vector-database",
    term: "vector database",
    forms: ["vector store", "vector DB"],
    level: "pro",
    plain: "A store that finds items by meaning, not by exact words.",
    example: "Search 'cheap flights' and the vector database also finds 'low-cost airfare'.",
  },
  {
    id: "inference",
    term: "inference",
    level: "pro",
    plain: "The moment an AI runs to produce an answer, as opposed to when it was trained.",
    example: "Inference on a local model is free but slower.",
  },
  {
    id: "quantization",
    term: "quantization",
    forms: ["quantized"],
    level: "pro",
    plain: "Shrinking an AI's numbers to less detail so it runs faster on smaller computers.",
    example: "A 4-bit quantized model fits on a gaming graphics card.",
  },
  {
    id: "latency",
    term: "latency",
    level: "pro",
    plain: "The wait time between asking for something and getting the first answer.",
    example: "The local model has lower latency because nothing goes online.",
  },
  {
    id: "rate-limit",
    term: "rate limit",
    forms: ["rate-limited", "rate limited"],
    level: "pro",
    plain: "A cap on how many requests you can send to a service in a set time.",
    example: "We hit the rate limit, so wait one minute and try again.",
  },
  {
    id: "idempotent",
    term: "idempotent",
    level: "pro",
    plain: "Safe to run more than once: the second run changes nothing extra.",
    example: "The setup step is idempotent, so running it twice is fine.",
  },
  {
    id: "race-condition",
    term: "race condition",
    level: "pro",
    plain: "A fault where the result depends on which of two things happens first.",
    example: "Two saves at once caused a race condition and lost one change.",
  },
  {
    id: "monorepo",
    term: "monorepo",
    level: "pro",
    plain: "One project folder that holds many related apps and libraries together.",
    example: "The desktop app and the web app live in one monorepo.",
  },
  {
    id: "ci",
    term: "CI",
    forms: ["continuous integration"],
    level: "pro",
    plain:
      "Continuous integration: automatic checks that run every time someone shares code changes.",
    example: "CI failed, so the change cannot go in yet.",
  },
  {
    id: "schema",
    term: "schema",
    level: "pro",
    plain: "A blueprint that says what shape data must have, like which fields and types.",
    example: "The schema says every user needs a name and an email.",
  },
  {
    id: "webhook",
    term: "webhook",
    level: "pro",
    plain: "An automatic message one service sends to another when something happens.",
    example: "A webhook tells our app when a payment goes through.",
  },
  {
    id: "oauth",
    term: "OAuth",
    level: "pro",
    plain:
      "A safe way to sign in to one app with an account from another, without sharing your password.",
    example: "Sign in with Google uses OAuth.",
  },
];

export const WORDS: readonly WordEntry[] = [...CORE_WORDS, ...AI_WORDS, ...TECH_WORDS];
