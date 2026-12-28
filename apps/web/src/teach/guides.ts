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
  /** Other pages that belong to this tab. Help uses this guide on them too. */
  readonly alsoOn?: readonly string[];
  /** A small drawing made from app parts: one row each, the first row marked. */
  readonly picture?: readonly string[];
  /** 1 to 3 tips for a user who already knows the basics. Only a heading may have none. */
  readonly moves: readonly string[];
  /** Questions for Help, each with an answer. Every main tab needs 3 or more (scripts/check-guides.ts). */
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
    Pick<
      Guide,
      "about" | "picture" | "questions" | "introducedIn" | "nameWithoutAi" | "news" | "alsoOn"
    >
  > = {},
): Guide => ({ id, page, name, line, moves, ...extra });

const qa = (question: string, answer: string, target?: string): GuideQuestion => ({
  question,
  answer,
  ...(target ? { target } : {}),
});

export const GUIDES: readonly Guide[] = [
  // Tabs
  guide(
    "chat",
    "/",
    "Leonidas Chat",
    "Talk with {ai} and run agents.",
    [
      "Say who the answer is for and what done looks like. The answer gets better.",
      "Type / in the message box to use a skill you saved.",
    ],
    {
      picture: ["Write my weekly update", "For my team, in 5 short lines"],
      questions: [
        qa(
          "What is this page for?",
          "This is where you talk with {ai}. Type what you want and send it. {ai} answers or does the work.",
        ),
        qa(
          "What should I try first?",
          "Ask for something small that you do every week, such as a short update. Say who it is for.",
        ),
        qa(
          "How do I get a better answer?",
          "Say who the answer is for and what done looks like. A clear goal gets a clear answer.",
        ),
        qa(
          "Can I break something by asking?",
          "A question changes nothing. If you set {ai} to ask first, it asks before it acts. Read each request before you approve it.",
        ),
      ],
    },
  ),
  guide(
    "command-center",
    "/command-center",
    "Command Center",
    "Your work and what needs you.",
    [
      "Start your day here. It shows what is waiting before you open anything else.",
      "Look at the Needs you box first. A job there waits for your answer.",
    ],
    {
      picture: ["Needs you", "1 job waits for your answer"],
      questions: [
        qa(
          "What is this page for?",
          "Command Center shows your work in one place. You see what needs you and what {ai} is doing now.",
        ),
        qa(
          "What should I look at first?",
          "Look at the box called Needs you. A job there waits for your answer.",
        ),
        qa(
          "Why is a box empty?",
          "A box stays empty when there is nothing to show. For example, it says no agent is working when none is.",
        ),
        qa(
          "How do I start a job from here?",
          "Type what you want in the Ask Leonidas box and send it. The chat opens for you.",
          '[aria-label="Ask Leonidas"]',
        ),
      ],
    },
  ),
  guide(
    "today",
    "/today",
    "Today",
    "Your priorities, schedule and briefing.",
    [
      "Give a task a due date. It shows here on that day.",
      "Press Plan today with Leonidas. Your priorities then show here as tick boxes.",
    ],
    {
      picture: ["Today's priorities", "Call the bank", "Send the invoice"],
      questions: [
        qa(
          "What is this page for?",
          "Today shows your day: your priorities, what is due, your goals and your briefing.",
        ),
        qa(
          "Why are my priorities empty?",
          "{ai} reads them from a checklist in your brief for today. Press Plan today with Leonidas and chat about your day. The tick boxes then show here.",
        ),
        qa(
          "How do I put a task on this page?",
          "Give the task a due date. It shows under Due today on that day. A late task shows there too.",
        ),
        qa(
          "What is the briefing?",
          "It is a short note for the day. When none exists yet, the page says so.",
        ),
      ],
    },
  ),
  guide(
    "inbox",
    "/inbox",
    "Notifications",
    "What needs you and what finished.",
    [
      "Use the type filter to see only what needs you, such as Approval needed.",
      "Open the Rules tab to choose which alerts make a sound.",
    ],
    {
      picture: ["Approval needed", "Finished", "Update"],
      questions: [
        qa(
          "What is this page for?",
          "Notifications lists what happened while you were away. Some jobs finished. Some stopped and need you.",
        ),
        qa(
          "How do I find only what needs me?",
          "Use the type filter. Pick Approval needed or Input needed. A job of that type waits for your answer.",
          '[aria-label="Filter by type"]',
        ),
        qa(
          "How do I find an old notification?",
          "Type a word in the search box at the top of the list.",
          '[aria-label="Search notifications"]',
        ),
        qa(
          "How do I make it quieter?",
          "Open the Rules tab. There you can set quiet hours and choose which alerts make a sound.",
        ),
      ],
    },
  ),
  guide(
    "mail",
    "/mail",
    "Mail",
    "Read and sort your email.",
    [
      "Ask {ai} to draft a reply. You read it before you send it.",
      "Type a word from the message in the search box. You do not need to open each folder.",
    ],
    {
      picture: ["Inbox", "From Sam: Lunch on Friday?"],
      questions: [
        qa(
          "What is this page for?",
          "Mail lets you read and sort your email here. You connect your Gmail account once.",
        ),
        qa(
          "Can {ai} read my mail?",
          "Only when you say yes. The page asks you first: Let your agents read your mail? You can say no.",
        ),
        qa(
          "Will it send a reply by itself?",
          "No. {ai} drafts a reply and you read it first. After you send, Mail waits 5 seconds, so you can still undo it.",
        ),
        qa(
          "How do I find one message?",
          "Type a word from it in the search box.",
          '[aria-label="Search mail"]',
        ),
      ],
    },
  ),
  guide(
    "tasks",
    "/tasks",
    "Tasks",
    "What to do and what is in progress.",
    [
      "Write how you will know the task is done. {ai} can then do more of it alone.",
      "On the board, drag a card to another column to change its status.",
    ],
    {
      picture: ["In progress", "Send the invoice", "Done when: Sam has it"],
      questions: [
        qa(
          "What is this page for?",
          "Tasks holds what you need to do. You see what waits, what is in progress and what is done.",
        ),
        qa(
          "How do I add a task?",
          "Press New task. You can also add a file to your AIOS task folder, and the task shows here.",
        ),
        qa(
          "What does a Done when list do?",
          "It says how you will know the task is done. With a clear list, {ai} can do more of the task alone.",
        ),
        qa("How do I change a task's status?", "On the board, drag its card to another column."),
      ],
    },
  ),
  guide(
    "projects",
    "/projects",
    "Projects",
    "The projects you work on.",
    ["Start your chats inside a project. {ai} then knows which files you mean."],
    {
      picture: ["My website", "Taxes 2026"],
      questions: [
        qa(
          "What is a project?",
          "A project is a folder for one topic. It holds the goal, rules and notes. A chat in it reads only that folder, so answers improve and cost less.",
        ),
        qa(
          "Why is this page empty?",
          "The page says No projects yet until you add one. Press Add a folder and pick a folder you work in.",
        ),
        qa(
          "Why start a chat inside a project?",
          "{ai} then knows which files you mean. You do not need to say where they are.",
        ),
      ],
    },
  ),
  guide(
    "memory",
    "/memory",
    "Memory",
    "What {ai} knows and remembers.",
    [
      "Ask {ai} to record a decision in a chat. Then search here to check what it saved.",
      "Pick a note to read it. Every note here is yours to read.",
    ],
    {
      alsoOn: ["/brain"],
      picture: ["Decisions", "Logs", "Wiki"],
      questions: [
        qa(
          "What is this page for?",
          "Memory shows the decisions, logs and wiki pages {ai} keeps. You can read all of them.",
        ),
        qa(
          "How do I make {ai} remember something?",
          "Ask {ai} in a chat to record it as a decision or a wiki page. Then search here to check that it saved.",
          '[aria-label="Search decisions, logs and wiki"]',
        ),
        qa(
          "Why does it say No AIOS folder connected yet?",
          "Memory reads notes from your AIOS folder. Connect that folder, and the areas {ai} keeps notes on show here.",
        ),
        qa(
          "Can I read what {ai} knows?",
          "Yes. You can read every decision, log and wiki page. Pick a note in the list to read it.",
        ),
      ],
    },
  ),
  guide(
    "library",
    "/library",
    "Skills",
    "Skills, reply styles and instructions.",
    ["When a chat goes well, ask {ai} to save it as a skill. Type / in a chat to use it."],
    {
      picture: ["Weekly update", "Write my update in 5 lines"],
      questions: [
        qa(
          "What is a skill?",
          "A skill is a saved set of steps. {ai} follows it each time you ask, so you do not repeat yourself.",
        ),
        qa("How do I make a skill?", "When a chat goes well, ask {ai} to save it as a skill."),
        qa(
          "How do I use a skill?",
          "Type / in the message box of a chat. Pick the skill from the list.",
        ),
        qa(
          "How do I find one skill?",
          "Type a word in the search box.",
          '[aria-label="Search skills"]',
        ),
      ],
    },
  ),
  guide(
    "subagents",
    "/subagents",
    "Agents",
    "Your agent team, what it ran and starters.",
    [
      "An agent is a helper with one job. Start with a ready-made one.",
      "Check Waiting for you first. An agent there stopped and needs your answer.",
    ],
    {
      picture: ["Running now", "Research the best price"],
      questions: [
        qa(
          "What is an agent?",
          "An agent is a helper with one job. {ai} can start agents to work on parts of a big task.",
        ),
        qa(
          "What does this page show?",
          "It shows what your agents ran: runs today, what runs now and what waits for you.",
        ),
        qa(
          "How do I find one run?",
          "Type a word in the search box, or filter by result.",
          '[aria-label="Search runs"]',
        ),
        qa("How do I stop an agent?", "Open the run and press Stop this agent."),
      ],
    },
  ),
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
  guide(
    "scribe",
    "/scribe",
    "Scribe",
    "Talk, and it types for you in any app.",
    [
      "Speak a messy draft. Then ask for a clean rewrite.",
      "Check Dictations to read what Scribe heard.",
    ],
    {
      picture: ["You say: um, send Sam the file", "It types: Send Sam the file."],
      questions: [
        qa(
          "What is Scribe?",
          "Scribe turns your voice into text. It types the words in the app you are using.",
        ),
        qa("How do I start?", "Press Start, speak, then press Stop. The words show on this page."),
        qa(
          "Where can I read what I said?",
          "Open Dictations. Each time you spoke is listed there.",
        ),
        qa(
          "Can it clean up my words?",
          "Yes. A rewrite takes your spoken words and makes them tidy. You pick the rewrite in Rewrites.",
        ),
      ],
    },
  ),
  guide(
    "meetings",
    "/meetings",
    "Meetings",
    "Record a call and read the notes.",
    ['Ask "what did I promise?" after each call.'],
    {
      picture: ["Call with Sam", "Notes and a transcript"],
      questions: [
        qa(
          "What is this page for?",
          "Meetings keeps your calls. After a call you can read the transcript and the notes.",
        ),
        qa(
          "What audio does it hear?",
          "You choose. The choices include Your mic, Call audio and All computer audio.",
        ),
        qa(
          "How do I find an old meeting?",
          "Use the filter at the top of the list, then pick a meeting to open it.",
          '[aria-label="Filter meetings"]',
        ),
        qa(
          "Is it safe to share a call?",
          "Ask the people on the call before you record. Check each setting before you start.",
        ),
      ],
    },
  ),
  guide(
    "images",
    "/images",
    "Images",
    "Make and keep pictures.",
    [
      "Describe the picture in plain words. Add the style you want at the end.",
      "Turn on Ask before an agent makes an image. You then approve each one.",
    ],
    {
      picture: ["A cat on a red chair", "Style: watercolor"],
      questions: [
        qa(
          "What is this page for?",
          "Images is where you make pictures and keep them. Your Library holds the ones you made.",
        ),
        qa(
          "How do I make a picture?",
          "Describe it in plain words. Add the style you want at the end, such as watercolor.",
        ),
        qa(
          "Does it cost money?",
          "A cloud model may cost money. A model on this PC is free but needs an NVIDIA graphics card. Check Image setup first.",
        ),
        qa(
          "Can an agent make images without asking me?",
          "Not when Ask before an agent makes an image is on. You can turn it on in the settings on this page.",
        ),
      ],
    },
  ),
  guide(
    "words",
    "/words",
    "Words",
    "Practice the hard words you opened in chat.",
    ["Press I know this on a word you have down. Chat stops underlining it."],
    {
      introducedIn: "0.124.316",
      news: {
        title: "Practice hard words",
        line: "Each underlined word you open in chat joins a short quiz. Practice until it sticks.",
        picture: ["What does token mean?", "4 answers to pick from"],
      },
      questions: [
        qa(
          "What is this page for?",
          "Words keeps every underlined word you opened in a chat. Practice them here until they stick.",
        ),
        qa("How do I add a word?", "Hover or tap an underlined word in a chat reply."),
        qa(
          "How do I see more or fewer underlines?",
          "Open Settings, then Appearance, then Word help. New underlines the most words.",
        ),
      ],
    },
  ),
  guide(
    "files",
    "/files",
    "Attachments",
    "Every attachment, screenshot and upload.",
    ["Search by the chat name too. You do not need to remember the file name."],
    {
      picture: ["Invoice.pdf", "Screenshot 2026-12-01"],
      questions: [
        qa(
          "What is this page for?",
          "Attachments lists every file you added to a chat: documents, screenshots and pictures.",
        ),
        qa(
          "How do I find a file?",
          "Type the file name or the chat name in the search box.",
          '[aria-label="Search files"]',
        ),
        qa("How do I see only pictures?", "Open the Images tab. The Documents tab shows the rest."),
        qa("How do I get back to the chat of a file?", "Pick the file, then press Open the chat."),
      ],
    },
  ),
  guide(
    "content",
    "/marketing",
    "Marketing",
    "Posts and campaigns.",
    [
      "Ask {ai} for three post ideas. Keep the one that sounds like you.",
      "Use the Needs approval filter. Nothing goes out until you say yes.",
    ],
    {
      picture: ["Needs approval", "Post: our spring offer"],
      questions: [
        qa(
          "What is this page for?",
          "Marketing holds your posts and campaigns. {ai} writes drafts and you decide which ones go out.",
        ),
        qa(
          "Will {ai} post by itself?",
          "A draft waits for your approval first. Use the Needs approval filter to see them.",
        ),
        qa(
          "What should I try first?",
          "Ask {ai} for three post ideas. Keep the one that sounds like you.",
        ),
      ],
    },
  ),
  guide(
    "deals",
    "/content",
    "Content",
    "Deals, scripts and what to film.",
    [
      "Open a deal to see its script, shot list and notes together.",
      "Look at Proposed deals. An agent drafted these and waits for your yes.",
    ],
    {
      picture: ["Proposed deals", "Film next"],
      questions: [
        qa(
          "What is this page for?",
          "Content tracks your deals and the videos for them. Each deal has a script, a shot list and notes.",
        ),
        qa(
          "How do I add a deal?",
          "Press New deal. An agent can also propose a deal, and it shows under Proposed deals.",
        ),
        qa(
          "What does Film next mean?",
          "It is the video to film first. Open it to see the script and the shot list.",
        ),
        qa(
          "Can I use this on two computers?",
          "Yes. Use Pair another computer. It gives you a code to type on the other computer.",
        ),
      ],
    },
  ),
  guide(
    "team",
    "/team",
    "Team",
    "Members, roles and areas.",
    ["Ask the business AI to add a person, or send them an invite."],
    {
      picture: ["Sam, Owner", "Alex, Editor"],
      questions: [
        qa(
          "What is this page for?",
          "Team shows who is on your business team, what each person does and who owns each area.",
        ),
        qa(
          "Why does it say No team in a personal workspace?",
          "Team is only for business workspaces. Switch to a business workspace to see members and roles.",
        ),
        qa(
          "How do I add a person?",
          "Ask the business AI to add the first member, or send an invite.",
        ),
      ],
    },
  ),
  guide(
    "developer",
    "/developer",
    "Developer",
    "Your Git work, pull requests and terminals.",
    [
      "Use the Pull requests tab when a change is ready for review.",
      "A terminal opens inside a chat. Use the terminal button in the chat header.",
    ],
    {
      alsoOn: ["/git", "/pull-requests"],
      picture: ["Git", "Pull requests", "Terminals"],
      questions: [
        qa(
          "What is this page for?",
          "Developer is for people who write software. It has three tabs: Git, Pull requests and Terminals.",
        ),
        qa(
          "What is a pull request?",
          "It is a request to add your change to a project. Someone reviews it first.",
        ),
        qa(
          "Where is my terminal?",
          "A terminal opens inside a chat. Open a chat and use the Show or hide the terminal button in its header.",
        ),
        qa("Do I need this page?", "Only if you write software. You can ignore it if you do not."),
      ],
    },
  ),
  guide(
    "usage",
    "/usage",
    "Usage",
    "How much of your plan you have used.",
    ["Check this before a big job. It shows how much of your plan is left."],
    {
      picture: ["Used this week", "Resets on Monday"],
      questions: [
        qa(
          "What is this page for?",
          "Usage shows how much of your AI plan you have used. It also shows which chats used the most.",
        ),
        qa(
          "Why does it say No quota readings in this period?",
          "That means no AI account has reported its limits yet. Use an AI account in a chat, then check again.",
        ),
        qa(
          "Why might the number be higher than my use?",
          "Another chat or device may share the same plan points.",
        ),
        qa(
          "Can I set a price for a model?",
          "Yes. Use Custom model prices to set the cost. Then Usage can show money as well as points.",
        ),
      ],
    },
  ),
  guide(
    "settings",
    "/settings",
    "Settings",
    "Change how {ai} works.",
    ["Use the search box. Type what you want to change."],
    {
      picture: ["Search settings", "Sound"],
      questions: [
        qa(
          "What is this page for?",
          "Settings changes how {ai} and the app work. The list on the left groups the choices.",
        ),
        qa(
          "How do I find one setting?",
          "Type a word in the search box on the left.",
          '[aria-label="Search settings"]',
        ),
        qa(
          "Will I break something?",
          "Some choices change what {ai} may do, such as when it asks first. Read the line under a choice before you change it.",
        ),
      ],
    },
  ),
  guide(
    "trading-dashboard",
    "/trading/dashboard",
    "Dashboard",
    "Your trading at a glance.",
    ["Look here first, before you place a trade."],
    {
      picture: ["Net return over time", "Room to Drawdown"],
      questions: [
        qa(
          "What is this page for?",
          "Dashboard shows your trading in one view. It has a chart of your net return and how much room you have left.",
        ),
        qa(
          "What is Room to Drawdown?",
          "It shows how much more you can lose before you break a firm rule.",
        ),
        qa(
          "Why is it empty?",
          "The page fills in as you add accounts and log trades. Start with Accounts.",
        ),
      ],
    },
  ),
  guide(
    "trading-journal",
    "/trading/journal",
    "Journal",
    "Log and review your trades.",
    [
      "Look for the same mistake on different days. Fix that one first.",
      "Press Review with AI to get a second view of a day.",
    ],
    {
      picture: ["Mon: 2 trades", "End-of-day note"],
      questions: [
        qa(
          "What is this page for?",
          "Journal is where you log each trade and look back at it later.",
        ),
        qa(
          "What should I write at the end of the day?",
          "Write an End-of-day note. Say what went well and what you would change.",
        ),
        qa(
          "Can I add a screenshot?",
          "Yes. Paste a screenshot on a trade row to keep it with the trade.",
        ),
        qa(
          "What does Review with AI do?",
          "It asks {ai} to read your day and give feedback. You decide what to do with it.",
        ),
      ],
    },
  ),
  guide(
    "trading-accounts",
    "/trading/accounts",
    "Accounts",
    "Your Evaluations and Funded accounts.",
    ["Search by the last 4 digits to find one account fast."],
    {
      picture: ["Firm A, Evaluation", "Firm B, Funded"],
      questions: [
        qa(
          "What is this page for?",
          "Accounts lists your trading accounts. An Evaluation is a test. A Funded account is one you passed.",
        ),
        qa(
          "How do I add an account?",
          "Press Add an account. Fill in the firm, the product, the size and the fee.",
        ),
        qa(
          "How do I find one account?",
          "Type the firm, the product or the last 4 digits in the search box.",
          '[aria-label="Search accounts"]',
        ),
      ],
    },
  ),
  guide(
    "trading-risk",
    "/trading/risk",
    "Risk",
    "How much you can lose today.",
    ["Check this page before you choose how many contracts to trade."],
    {
      picture: ["Contracts", "Points", "Dollars at risk"],
      questions: [
        qa(
          "What is this page for?",
          "Risk helps you size a trade. It shows how many dollars are at risk for a number of contracts.",
        ),
        qa(
          "Why does it say Risk needs a pack?",
          "A pack holds your firm rules. Link a pack folder in workspace settings. Until then, use the position size calculator.",
        ),
        qa(
          "Can I work out if an Evaluation is worth its fee?",
          "Yes. Use the Expected value box. Fill in the fee, the pass rate and the Payout numbers.",
        ),
      ],
    },
  ),
  guide(
    "trading-money",
    "/trading/money",
    "Money",
    "Firm fees, Payouts and Total cost.",
    ["Count fees as well as Payouts. Total cost shows both."],
    {
      picture: ["Firm fees", "Payouts", "Total cost"],
      questions: [
        qa("What is this page for?", "Money shows what you paid to firms and what they paid you."),
        qa(
          "What is Total cost?",
          "It is the money you spent in the period you picked. Compare it with your Payouts.",
        ),
        qa(
          "Why does it say No Payouts yet?",
          "You have not logged a Payout. Add one and it shows here.",
        ),
      ],
    },
  ),
  guide(
    "trading-crew",
    "/trading/crew",
    "Crew",
    "Your Crew board.",
    ["You choose what the crew sees. Payouts and money stay private until you share them."],
    {
      picture: ["Streaks", "Share with the Crew"],
      questions: [
        qa(
          "What is this page for?",
          "Crew is a board for you and people you trust. You compare how you are doing.",
        ),
        qa(
          "What does the crew see?",
          "Only what you choose. Money stays private until you press Share with the Crew.",
        ),
        qa(
          "Why does it say No one shares streaks yet?",
          "Nobody on your crew has shared a streak. It shows here when they do.",
        ),
      ],
    },
  ),
  guide(
    "trading-library",
    "/trading/library",
    "Library",
    "Your course, firm pages, cards and saved resources.",
    ["One search box finds lessons, pages, cards and posts."],
    {
      picture: ["Lessons", "Flashcards", "Saved"],
      questions: [
        qa(
          "What is this page for?",
          "Library holds your course, firm pages, flashcards and anything you saved.",
        ),
        qa(
          "How do I find one thing?",
          "Use the Search the Library box. It finds lessons, pages, cards and posts.",
        ),
        qa(
          "Why are the flashcards empty?",
          "Flashcards show here when your course pack has cards. Add cards to the pack to study them.",
        ),
      ],
    },
  ),

  // Sidebar headings
  guide("group-home", "/", "Main", "Chat and Command Center, always one click away.", [
    "Chat is where you ask. Command Center shows what needs you.",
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
