/**
 * The ready-made starts: one short list for each page that can be empty.
 *
 * A start does one of three things. `prompt` opens a new chat with the words already typed. The user
 * reads them and presses send. `route` goes to another page. `action` runs a control that the page
 * itself wires, such as the folder picker. A page that cannot wire an action leaves that start out.
 *
 * Text is plain words. `{ai}` is the AI's name.
 */
export const START_PAGES = [
  "today",
  "tasks",
  "projects",
  "memory",
  "skills",
  "agents",
  "images",
  "files",
  "mail",
  "scribe",
  "marketing",
  "content",
  "team",
  "accounts",
  "journal",
  "money",
  "crew",
  "trading_library",
] as const;
export type StartPage = (typeof START_PAGES)[number];

export type StartAction =
  | "add-folder"
  | "connect-mail"
  | "scribe-try"
  | "new-deal"
  | "new-account"
  | "new-trade"
  | "new-cost"
  | "new-payout"
  | "image-setup"
  | "invite";

/** What a start needs before it can work. `mail` and `calendar` are connected accounts. */
export type StartNeed = "mail" | "calendar";

export interface Start {
  readonly id: string;
  readonly name: string;
  /** One plain sentence: what the user gets. */
  readonly line: string;
  readonly prompt?: string;
  readonly route?: string;
  readonly action?: StartAction;
  readonly needs?: StartNeed;
  /** Shows only until this account is connected. It is the connect step itself. */
  readonly until?: StartNeed;
}

const ASK_FIRST = "Do not save or change anything until I say yes.";

export const STARTS: Readonly<Record<StartPage, readonly Start[]>> = {
  today: [
    {
      id: "plan-day",
      name: "Plan my day",
      line: "Asks me 3 questions, then writes my priorities as tick boxes.",
      prompt: `Plan my day. Ask me 3 short questions, one at a time. Then write my priorities for today as a list of tick boxes. ${ASK_FIRST}`,
    },
    {
      id: "set-goals",
      name: "Set my goals",
      line: "A 10 minute chat that ends with 3 goals.",
      prompt: `Help me set my goals. Ask me short questions, one at a time, for about 10 minutes. End with 3 goals that I can check. ${ASK_FIRST}`,
    },
    {
      id: "morning-briefing",
      name: "Morning briefing",
      line: "A short note at 8:00 AM on weekdays.",
      route: "/automations",
    },
    {
      id: "evening-wrap-up",
      name: "Evening wrap-up",
      line: "What got done and what is left, at 5:00 PM.",
      route: "/automations",
    },
  ],
  tasks: [
    {
      id: "first-task",
      name: "My first task",
      line: "Makes one task with a Done when line, so I see how it works.",
      prompt: `Help me make my first task. Ask me what it is. Then write it with a "Done when" line that I can check. ${ASK_FIRST}`,
    },
    {
      id: "week-list",
      name: "This week's list",
      line: "Turns my week into 5 or fewer tasks.",
      prompt: `Ask me what I need to do this week. Then turn my answer into 5 tasks or fewer. Show them to me first. ${ASK_FIRST}`,
    },
    {
      id: "bills",
      name: "Bills and renewals",
      line: "A task for each bill I name, with a due date.",
      prompt: `I will tell you my bills and renewals. Make one task for each, with a due date. Ask me for any date that I forget. ${ASK_FIRST}`,
    },
    {
      id: "clear-head",
      name: "Clear my head",
      line: "I type what is on my mind and it becomes tasks.",
      prompt: `I will type everything that is on my mind. Sort it into tasks. Show me the list first. ${ASK_FIRST}`,
    },
  ],
  projects: [
    {
      id: "add-folder",
      name: "Add a folder I work in",
      line: "Opens the folder picker.",
      action: "add-folder",
    },
    {
      id: "home-life",
      name: "Home and life",
      line: "A project for bills, health and plans.",
      prompt: `Help me make a project for my home and life: bills, health and plans. Ask me what to put in it. ${ASK_FIRST}`,
    },
    {
      id: "side-project",
      name: "Side project",
      line: "A project with a goal and a rules note.",
      prompt: `Help me make a project for a side project. Ask me for its goal. Then write a short rules note for it. ${ASK_FIRST}`,
    },
    {
      id: "learning",
      name: "Learning",
      line: "A project for a course or a skill I want to learn.",
      prompt: `Help me make a project for something I want to learn. Ask me what it is and how much time I have. ${ASK_FIRST}`,
    },
  ],
  memory: [
    {
      id: "about-me",
      name: "Tell {ai} about me",
      line: "A short chat. {ai} saves 5 facts, and I can read each one here.",
      prompt: `Ask me short questions, one at a time, so that you know me better. Then save 5 facts about me. Show me each fact before you save it. ${ASK_FIRST}`,
    },
    {
      id: "answer-style",
      name: "How I like answers",
      line: "Short or long, plain or technical.",
      prompt: `Ask me how I like answers: short or long, plain or technical. Then write my answer as a note. ${ASK_FIRST}`,
    },
    {
      id: "my-people",
      name: "My people",
      line: "Names of people I work with and what they do.",
      prompt: `I will list people I work with. Write a short note for each one: name and what they do. ${ASK_FIRST}`,
    },
    {
      id: "connect-aios",
      name: "Connect my AIOS folder",
      line: "Picks a folder, so notes show here.",
      route: "/tasks",
    },
  ],
  skills: [
    {
      id: "weekly-update",
      name: "Weekly update",
      line: "Turns my notes into a 5 line update.",
      prompt: `Make a skill named "Weekly update". When I paste my notes, it writes a 5 line update. Ask me what the update is for. ${ASK_FIRST}`,
    },
    {
      id: "polite-reply",
      name: "Polite reply",
      line: "Rewrites a rough message so it sounds kind.",
      prompt: `Make a skill named "Polite reply". When I paste a rough message, it rewrites it so it sounds kind and clear. ${ASK_FIRST}`,
    },
    {
      id: "meeting-notes",
      name: "Meeting notes",
      line: "Turns a pasted transcript into notes and next steps.",
      prompt: `Make a skill named "Meeting notes". When I paste a transcript, it writes short notes and a list of next steps. ${ASK_FIRST}`,
    },
    {
      id: "explain-simply",
      name: "Explain it simply",
      line: "Rewrites hard text in plain words.",
      prompt: `Make a skill named "Explain it simply". When I paste hard text, it rewrites it in plain words. ${ASK_FIRST}`,
    },
    {
      id: "save-last-chat",
      name: "Save my last chat",
      line: "Turns the last good chat into a skill.",
      prompt: `Look at my last good chat. Turn what worked into a skill that I can use again. Show me the skill first. ${ASK_FIRST}`,
    },
  ],
  agents: [
    {
      id: "researcher",
      name: "Researcher",
      line: "Reads the web and gives me a short answer with sources.",
      prompt: `Act as a researcher. Ask me what to look up. Read the web. Give me a short answer with the sources. Do not make anything up.`,
    },
    {
      id: "checker",
      name: "Checker",
      line: "Reads my draft and lists what is unclear.",
      prompt: `Act as a checker. I will paste a draft. List what is unclear or missing. Do not rewrite it.`,
    },
    {
      id: "planner",
      name: "Planner",
      line: "Breaks a big job into small steps.",
      prompt: `Act as a planner. Ask me what the big job is. Break it into small steps in the right order.`,
    },
    {
      id: "summarizer",
      name: "Summarizer",
      line: "Reads a long file and tells me the 5 key points.",
      prompt: `Act as a summarizer. I will give you a long file. Tell me the 5 key points. Use only what the file says.`,
    },
  ],
  images: [
    {
      id: "first-picture",
      name: "Make my first picture",
      line: "A picture from one plain sentence.",
      prompt: `Make a picture for me. Ask me for one plain sentence that says what it shows.`,
    },
    {
      id: "profile-picture",
      name: "Profile picture",
      line: "A clean portrait style.",
      prompt: `Make a profile picture for me in a clean portrait style. Ask me what I look like and what mood I want.`,
    },
    {
      id: "post-picture",
      name: "Post picture",
      line: "A square picture for a social post.",
      prompt: `Make a square picture for a social post. Ask me what the post is about.`,
    },
    {
      id: "image-engine",
      name: "Set up my image engine",
      line: "Checks my PC and picks cloud or this PC.",
      action: "image-setup",
    },
  ],
  files: [
    {
      id: "first-file",
      name: "Add my first file",
      line: "Opens a chat with a file picker.",
      prompt: `I will add a file in this chat. Tell me what is in it.`,
    },
    {
      id: "summarize-pdf",
      name: "Summarize a PDF",
      line: "Add a PDF and get 5 key points.",
      prompt: `I will add a PDF in this chat. Tell me the 5 key points. Use only what it says.`,
    },
    {
      id: "read-screenshot",
      name: "Read a screenshot",
      line: "Add a screenshot and get what it says.",
      prompt: `I will add a screenshot in this chat. Tell me what it says.`,
    },
  ],
  mail: [
    {
      id: "connect-gmail",
      name: "Connect Gmail",
      line: "The one step that opens the list.",
      action: "connect-mail",
      until: "mail",
    },
    {
      id: "sort-inbox",
      name: "Sort my inbox",
      line: "{ai} drafts labels. I approve each one.",
      prompt: `Look at my inbox. Suggest labels for my mail. Do not change any email. I will approve each label first.`,
      needs: "mail",
    },
    {
      id: "draft-replies",
      name: "Draft replies",
      line: "{ai} drafts 3 replies. I read them before I send.",
      prompt: `Draft 3 replies to the emails that need an answer. Save them as drafts only. Do not send anything.`,
      needs: "mail",
    },
    {
      id: "morning-mail",
      name: "Morning mail summary",
      line: "A short summary of new mail at 8:00 AM.",
      route: "/automations",
      needs: "mail",
    },
  ],
  scribe: [
    {
      id: "try-it-now",
      name: "Try it now",
      line: "Speak for 10 seconds and see the words.",
      action: "scribe-try",
    },
    {
      id: "clean-rewrite",
      name: "Clean rewrite",
      line: "Speak a messy note and get it tidy.",
      route: "/scribe?tab=rewrite",
    },
    {
      id: "email-voice",
      name: "Email in my voice",
      line: "Speak a reply and get an email.",
      route: "/scribe?tab=rewrite",
    },
  ],
  marketing: [
    {
      id: "post-ideas",
      name: "Three post ideas",
      line: "{ai} drafts 3 and I keep one.",
      prompt: `Give me 3 social post ideas for my business. Ask me what my business does first. Do not post anything.`,
    },
    {
      id: "week-of-posts",
      name: "Week of posts",
      line: "A 5 post plan that waits for my approval.",
      prompt: `Make a plan of 5 social posts for this week. Show it to me first. Do not post anything until I say yes.`,
    },
    {
      id: "article-to-posts",
      name: "Turn an article into posts",
      line: "Paste a link and get 3 posts.",
      prompt: `I will paste a link to an article. Write 3 social posts from it. Do not post anything.`,
    },
  ],
  content: [
    {
      id: "first-deal",
      name: "Add my first deal",
      line: "A short form with the brand and the pay.",
      action: "new-deal",
    },
    {
      id: "script-from-brief",
      name: "Script from a brief",
      line: "Paste a brief and get a script and a shot list.",
      prompt: `I will paste a brand brief. Write a script and a shot list from it. ${ASK_FIRST}`,
    },
    {
      id: "film-plan",
      name: "Film plan",
      line: "Puts my deals in the order I should film them.",
      prompt: `Look at my deals. Put them in the order that I should film them. Give a short reason for each.`,
    },
  ],
  team: [
    {
      id: "first-person",
      name: "Add the first person",
      line: "Asks the business AI to add a member.",
      prompt: `Help me add the first person to my team. Ask me for their name and what they do. ${ASK_FIRST}`,
    },
    {
      id: "send-invite",
      name: "Send an invite",
      line: "Makes an invite link.",
      action: "invite",
    },
    {
      id: "name-areas",
      name: "Name the areas",
      line: "Lists the business areas and who owns each.",
      prompt: `List the areas of my business. Ask me who owns each one. ${ASK_FIRST}`,
    },
  ],
  accounts: [
    {
      id: "first-evaluation",
      name: "Add my first Evaluation",
      line: "A trading account that you are trying to pass.",
      action: "new-account",
    },
    {
      id: "funded-account",
      name: "Add a Funded account",
      line: "A trading account that you passed.",
      action: "new-account",
    },
    {
      id: "import-file",
      name: "Import from a file",
      line: "Reads your trades from a file you pick.",
      action: "new-trade",
    },
  ],
  journal: [
    {
      id: "first-trade",
      name: "Log my first trade",
      line: "A short form with the trade you made.",
      action: "new-trade",
    },
    {
      id: "day-note",
      name: "End-of-day note",
      line: "A few words on how the day went.",
      prompt: `Help me write an end-of-day trading note. Ask me 3 short questions about my day. ${ASK_FIRST}`,
    },
    {
      id: "screenshot-trade",
      name: "Paste a screenshot to a trade",
      line: "Adds a chart picture to one trade.",
      prompt: `I will add a chart screenshot in this chat. Tell me what it shows. ${ASK_FIRST}`,
    },
  ],
  money: [
    {
      id: "firm-fee",
      name: "Add a firm fee",
      line: "A cost you paid to a trading firm.",
      action: "new-cost",
    },
    {
      id: "payout",
      name: "Add a Payout",
      line: "Money a firm paid out to you.",
      action: "new-payout",
    },
    {
      id: "fee-cap",
      name: "Add a monthly fee cap",
      line: "A limit on what you spend each month.",
      action: "new-cost",
    },
  ],
  crew: [
    {
      id: "invite-friend",
      name: "Invite a friend",
      line: "Makes an invite link for a friend.",
      action: "invite",
    },
    {
      id: "share-streak",
      name: "Share my streak",
      line: "Lets your crew see how many days in a row you kept up.",
      action: "invite",
    },
  ],
  trading_library: [
    {
      id: "course-pack",
      name: "Link a course pack",
      line: "Adds a course that you own.",
      prompt: `Help me link a trading course pack. Ask me where the course files are. ${ASK_FIRST}`,
    },
    {
      id: "save-link",
      name: "Save a link",
      line: "Keeps a web page for later.",
      prompt: `I will paste a link. Save it in my library with a short note. ${ASK_FIRST}`,
    },
    {
      id: "flashcards",
      name: "Add flashcards",
      line: "Makes question and answer cards from my notes.",
      prompt: `I will paste my trading notes. Turn them into flashcards: a question and an answer for each. ${ASK_FIRST}`,
    },
  ],
};
