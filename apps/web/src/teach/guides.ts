// One guide per feature. Every teaching surface (hover card, tour, Help, spotlight) reads these
// records, so nobody writes the same text twice. Keep this file free of imports: the guide check
// in scripts/check-guides.ts loads it with plain Node.

export interface GuideQuestion {
  readonly question: string;
  readonly answer: string;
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
  /** A small drawing made from app parts: one row each, the first row marked. */
  readonly picture?: readonly string[];
  /** 1 to 3 tips for a user who already knows the basics. */
  readonly moves: readonly string[];
  /** Questions for Help, each with an answer. Required for Automations in this release. */
  readonly questions?: readonly GuideQuestion[];
  /** The app version that added a big new feature. Only a big feature sets it. */
  readonly introducedIn?: string;
}

/** What `{ai}` becomes when no AI name is known. */
export const AI_FALLBACK = "Leonidas";

const guide = (
  id: string,
  page: string,
  name: string,
  line: string,
  moves: readonly string[],
  extra: Partial<Pick<Guide, "picture" | "questions" | "introducedIn" | "nameWithoutAi">> = {},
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
    "Tasks and Today share one list. Add a task once and it shows in both.",
  ]),
  guide("inbox", "/inbox", "Notifications", "What needs you and what finished.", [
    "A number on this tab means a job stopped and waits for you.",
  ]),
  guide("mail", "/mail", "Mail", "Read and sort your email.", [
    "Ask {ai} to sort your inbox. You choose what happens to each message.",
  ]),
  guide("tasks", "/tasks", "Tasks", "What to do and what is in progress.", [
    "Keep only a few tasks in progress at once. Finish one before you start the next.",
  ]),
  guide("projects", "/projects", "Projects", "The projects you work on.", [
    "Open a project, then start a chat in it. {ai} then knows which files you mean.",
  ]),
  guide("memory", "/memory", "Memory", "What {ai} knows and remembers.", [
    'Tell {ai} "remember this". It is saved here, and you can edit it.',
  ]),
  guide("library", "/library", "Skills", "Skills, reply styles and instructions.", [
    "A skill is a saved way of doing one job. Add one when you repeat the same request.",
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
      questions: [
        {
          question: "What is this page for?",
          answer:
            "This page holds jobs {ai} does by itself. Pick a time, and the work is done while you are away.",
        },
        {
          question: "How do I make one?",
          answer: "Press New. Then tell {ai} the job in your own words.",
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
    "Find a file you sent before here. You do not need to upload it again.",
  ]),
  guide("content", "/marketing", "Marketing", "Posts and campaigns.", [
    "Ask {ai} for three post ideas. Keep the one that sounds like you.",
  ]),
  guide("deals", "/content", "Content", "Deals, scripts and what to film.", [
    "Write the script here first. Then you know what to film.",
  ]),
  guide("team", "/team", "Team", "Members, roles and areas.", [
    "Give each person only the areas they need.",
  ]),
  guide("developer", "/developer", "Developer", "Your Git work, pull requests and terminals.", [
    "Open a pull request from here when a change is ready for review.",
  ]),
  guide("usage", "/usage", "Usage", "How much of your plan you have used.", [
    "Check this before a big job. It shows how much of your plan is left.",
  ]),
  guide("settings", "/settings", "Settings", "Change how {ai} works.", [
    "Change one setting at a time. Then you know which one did what.",
  ]),
  guide("trading-dashboard", "/trading/dashboard", "Dashboard", "Your trading at a glance.", [
    "Look here first, before you place a trade.",
  ]),
  guide("trading-journal", "/trading/journal", "Journal", "Log and review your trades.", [
    "Write one line on why you took each trade. Review them on Friday.",
  ]),
  guide(
    "trading-accounts",
    "/trading/accounts",
    "Accounts",
    "Your Evaluations and Funded accounts.",
    ["Check the account rules before you size a trade."],
  ),
  guide("trading-risk", "/trading/risk", "Risk", "How much you can lose today.", [
    "Set your daily limit here before the market opens.",
  ]),
  guide("trading-money", "/trading/money", "Money", "Firm fees, Payouts and Total cost.", [
    "Count fees as well as Payouts. Total cost shows both.",
  ]),
  guide("trading-crew", "/trading/crew", "Crew", "Your Crew board.", [
    "Pin the one thing the crew must do this week.",
  ]),
  guide(
    "trading-library",
    "/trading/library",
    "Library",
    "Your course, firm pages, cards and saved resources.",
    ["Save a resource here when you read it, so you can find it again."],
  ),

  // Sidebar headings
  guide("group-home", "/", "Main", "Chat and Home, always one click away.", [
    "Chat is where you ask. Home shows what needs you.",
  ]),
  guide("group-work", "/today", "Work", "The things you use every day.", [
    "Tasks and Today share one list.",
  ]),
  guide(
    "group-brain",
    "/memory",
    "{ai}'s Brain",
    "Your AIOS's brain.",
    [
      "AIOS means AI operating system. It is the folder where {ai} keeps what it knows, what it can do and what it does alone.",
    ],
    {
      nameWithoutAi: "AI Brain",
      picture: ["What it knows", "What it can do", "What it does alone"],
    },
  ),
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
    "Check the board once a day.",
  ]),
];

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
