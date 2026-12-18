// One guide per feature. Every teaching surface (hover card, tour, Help, spotlight) reads these
// records, so nobody writes the same text twice. Keep this file free of imports: the guide check
// in scripts/check-guides.ts loads it with plain Node.

export interface GuideQuestion {
  readonly question: string;
  readonly answer: string;
  /** A CSS selector for the control that "Show me where" points at. */
  readonly target?: string;
}

/** What the update spotlight says about a big new feature. */
export interface GuideNews {
  readonly title: string;
  readonly line: string;
  readonly picture: readonly string[];
}

export interface Guide {
  /** A tab id from railItems.ts, or "group-" and a group id for a sidebar heading. */
  readonly id: string;
  /** The page it opens (a group: its first page). */
  readonly page: string;
  /** The name on the card. `{ai}` becomes the AI's name. */
  readonly name: string;
  /** The name when no AI name is known. Only needed when `name` holds `{ai}`. */
  readonly nameWithoutAi?: string;
  /** One plain sentence. It shows first on hover. `{ai}` becomes the AI's name. */
  readonly line: string;
  /** One or two plain sentences that explain a term on the card. It is not a tip. */
  readonly about?: string;
  /** A small drawing made from app parts: one row each, the first row marked. */
  readonly picture?: readonly string[];
  /** 1 to 3 tips for a user who already knows the basics. Only a heading may have none. */
  readonly moves: readonly string[];
  /** Questions for Help, each with an answer. Required for Automations in this release. */
  readonly questions?: readonly GuideQuestion[];
  /** The app version that added a big new feature. Only a big feature sets it. */
  readonly introducedIn?: string;
  /** The spotlight card for that feature. */
  readonly news?: GuideNews;
}

/** What `{ai}` becomes when no AI name is known. */
export const AI_FALLBACK = "Leonidas";

const guide = (
  id: string,
  page: string,
  name: string,
  line: string,
  moves: readonly string[],
  extra: Partial<
    Pick<Guide, "about" | "picture" | "questions" | "introducedIn" | "nameWithoutAi" | "news">
  > = {},
): Guide => ({ id, page, name, line, moves, ...extra });

export const GUIDES: readonly Guide[] = [
  // Tabs
  guide("chat", "/", "Leonidas Chat", "Talk with {ai} and run agents.", [
    "Say who the answer is for and what done looks like. The answer gets better.",
  ]),
  guide("command-center", "/command-center", "Home", "Your work and what needs you.", [
    "Start your day here. It shows what is waiting before you open anything else.",
  ]),
  guide("today", "/today", "Today", "Your priorities, schedule and briefing.", [
    "Give a task a due date. It shows here on that day.",
  ]),
  guide("inbox", "/inbox", "Notifications", "What needs you and what finished.", [
    "A number on this tab means a job stopped and waits for you.",
  ]),
  guide("mail", "/mail", "Mail", "Read and sort your email.", [
    "Ask {ai} to draft a reply. You read it before you send it.",
  ]),
  guide("tasks", "/tasks", "Tasks", "What to do and what is in progress.", [
    "Write how you will know the task is done. {ai} can then do more of it alone.",
  ]),
  guide("projects", "/projects", "Projects", "The projects you work on.", [
    "Open a project, then start a chat in it. {ai} then knows which files you mean.",
  ]),
  guide("memory", "/memory", "Memory", "What {ai} knows and remembers.", [
    'Say "remember this" in a chat. Then search here to check what {ai} saved.',
  ]),
  guide("library", "/library", "Skills", "Skills, reply styles and instructions.", [
    "When a chat goes well, ask {ai} to save it as a skill. Type / in a chat to use it.",
  ]),
  guide("subagents", "/subagents", "Agents", "Your agent team, what it ran and starters.", [
    "An agent is a helper with one job. Start with a ready-made one.",
  ]),
  guide(
    "automations",
    "/automations",
    "Automations",
    "Jobs {ai} does by itself, at a time you pick.",
    ['Add "only tell me if something changed". It stays quiet until it matters.'],
    {
      picture: ["Every weekday at 8:00 AM", "Tell me my top 3 things"],
      introducedIn: "0.1.0",
      news: {
        title: "Ready-made jobs",
        line: "Turn on a common job with one click. {ai} does it while you are away.",
        picture: ["Morning plan", "Weekdays at 8:00 AM"],
      },
      questions: [
        {
          question: "What is this page for?",
          answer:
            "This page holds jobs {ai} does by itself. Pick a time, and the work is done while you are away.",
        },
        {
          question: "How do I make one?",
          answer: "Press New. Then tell {ai} the job in your own words.",
          target: '[data-guide="automations-new"]',
        },
        {
          question: "What should I try first?",
          answer: "Start with a morning briefing. It shows your top 3 things at 8:00 AM.",
        },
      ],
    },
  ),
  guide("scribe", "/scribe", "Scribe", "Talk, and it types for you in any app.", [
    "Speak a messy draft. Then ask for a clean rewrite.",
  ]),
  guide("meetings", "/meetings", "Meetings", "Record a call and read the notes.", [
    'Ask "what did I promise?" after each call.',
  ]),
  guide("images", "/images", "Images", "Make and keep pictures.", [
    "Describe the picture in plain words. Add the style you want at the end.",
  ]),
  guide("files", "/files", "Attachments", "Every attachment, screenshot and upload.", [
    "Search by the chat name too. You do not need to remember the file name.",
  ]),
  guide("content", "/marketing", "Marketing", "Posts and campaigns.", [
    "Ask {ai} for three post ideas. Keep the one that sounds like you.",
  ]),
  guide("deals", "/content", "Content", "Deals, scripts and what to film.", [
    "Open a deal to see its script, shot list and notes together.",
  ]),
  guide("team", "/team", "Team", "Members, roles and areas.", [
    "Ask the business AI to add a person, or send them an invite.",
  ]),
  guide("developer", "/developer", "Developer", "Your Git work, pull requests and terminals.", [
    "Open a pull request from here when a change is ready for review.",
  ]),
  guide("usage", "/usage", "Usage", "How much of your plan you have used.", [
    "Check this before a big job. It shows how much of your plan is left.",
  ]),
  guide("settings", "/settings", "Settings", "Change how {ai} works.", [
    "Use the search box. Type what you want to change.",
  ]),
  guide("trading-dashboard", "/trading/dashboard", "Dashboard", "Your trading at a glance.", [
    "Look here first, before you place a trade.",
  ]),
  guide("trading-journal", "/trading/journal", "Journal", "Log and review your trades.", [
    "Look for the same mistake on different days. Fix that one first.",
  ]),
  guide(
    "trading-accounts",
    "/trading/accounts",
    "Accounts",
    "Your Evaluations and Funded accounts.",
    ["Search by the last 4 digits to find one account fast."],
  ),
  guide("trading-risk", "/trading/risk", "Risk", "How much you can lose today.", [
    "Check this page before you choose how many contracts to trade.",
  ]),
  guide("trading-money", "/trading/money", "Money", "Firm fees, Payouts and Total cost.", [
    "Count fees as well as Payouts. Total cost shows both.",
  ]),
  guide("trading-crew", "/trading/crew", "Crew", "Your Crew board.", [
    "You choose what the crew sees. Payouts and money stay private until you share them.",
  ]),
  guide(
    "trading-library",
    "/trading/library",
    "Library",
    "Your course, firm pages, cards and saved resources.",
    ["One search box finds lessons, pages, cards and posts."],
  ),

  // Sidebar headings
  guide("group-home", "/", "Main", "Chat and Home, always one click away.", [
    "Chat is where you ask. Home shows what needs you.",
  ]),
  guide("group-work", "/today", "Work", "The things you use every day.", [
    "A task with a due date also shows in Today.",
  ]),
  guide("group-brain", "/memory", "{ai}'s Brain", "Your AIOS's brain.", [], {
    about:
      "AIOS means AI operating system. It is the folder where {ai} keeps what it knows, what it can do and what it does alone.",
    nameWithoutAi: "AI Brain",
    picture: ["What it knows", "What it can do", "What it does alone"],
  }),
  guide("group-create", "/scribe", "Create", "Make things with your voice and your words.", [
    "Scribe works in every app on your PC.",
  ]),
  guide("group-business", "/marketing", "Business", "Posts, deals and your team.", [
    "These tabs show for a business workspace. You can show them in Settings.",
  ]),
  guide("group-builder", "/developer", "Builder", "Tools for people who write software.", [
    "You can ignore this group if you do not write software.",
  ]),
  guide("group-trade", "/trading/dashboard", "Trade", "Your trading pages.", [
    "Start at the Dashboard and read down.",
  ]),
  guide("group-learn", "/trading/library", "Learn", "Your course and saved reading.", [
    "Read one lesson, then write down one thing to try.",
  ]),
  guide("group-crew", "/trading/crew", "Crew", "Your crew and what it works on.", [
    "Compare results with people you trust. Your money stays private until you share it.",
  ]),
];

/** Help's questions on a page with no questions of its own. The answers come from its guide. */
export function generalQuestions(entry: Guide | undefined): readonly GuideQuestion[] {
  const about = entry ? [entry.line, entry.about].filter(Boolean).join(" ") : null;
  const move = entry?.moves[0];
  return [
    ...(about ? [{ question: "What is this page for?", answer: about }] : []),
    ...(move ? [{ question: "What is a good tip?", answer: move }] : []),
    {
      question: "What can I ask here?",
      answer: "Ask about this page or any sidebar tab. For real work, type in Leonidas Chat.",
    },
  ];
}

const BY_ID: ReadonlyMap<string, Guide> = new Map(GUIDES.map((entry) => [entry.id, entry]));

export function guideFor(id: string): Guide | undefined {
  return BY_ID.get(id);
}

/** Put the AI's name into guide text. With no name, the text says "Leonidas". */
export function fillAi(text: string, ai: string | null | undefined): string {
  return text.replaceAll("{ai}", ai?.trim() || AI_FALLBACK);
}

/** The name on a card or heading. A name with no AI name known uses `nameWithoutAi`. */
export function guideName(entry: Guide, ai: string | null | undefined): string {
  if (!ai?.trim() && entry.nameWithoutAi) return entry.nameWithoutAi;
  return fillAi(entry.name, ai);
}

/** The old rail tooltip: a name, a colon, and the line in lower case. */
export function tabTooltip(label: string, line: string): string {
  const plain = fillAi(line, null).replace(/\.$/, "");
  const lowered = /^[A-Z][a-z]/.test(plain)
    ? plain.charAt(0).toLowerCase() + plain.slice(1)
    : plain;
  return `${label}: ${lowered}`;
}

/** The AI's name from the identity file, or null. SetupFlow writes the line "Your AI is called X." */
export function parseAiName(identityFile: string): string | null {
  const match = /^Your AI is called (.+?)\.\s*$/m.exec(identityFile);
  const name = match?.[1]?.trim();
  return name ? name : null;
}

/** The name setup wrote, or the name in workspace.json, or null. */
export function resolveAiName(
  identityFile: string,
  workspaceName: string | null | undefined,
): string | null {
  return parseAiName(identityFile) ?? (workspaceName?.trim() || null);
}
