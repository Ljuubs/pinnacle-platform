// Invented people for the coach and therapist dashboard mock-up (8 Dec 2026).
// Nothing here is read from the database; the pages under /mockup are a
// design to agree before anything is built.

export type Stage = "not-sent" | "sent" | "in-progress" | "overdue" | "submitted" | "released";

export type MockClient = {
  slug: string;
  name: string;
  cohort: string;
  /** How many of the seven programme steps are done. */
  stepsDone: number;
  stage: Stage;
  /** The assessment the stage is about. */
  kind: "Pre-program" | "Post-program";
  answered?: number;
  lastNote: string;
  messages: number;
  alsoWith?: string;
};

export const COACH = {
  name: "Morgan Ellis",
  role: "Coach",
  email: "morgan.ellis@example.com",
  phone: "+44 20 7946 0123",
  since: "November 2026",
  cohorts: ["Summit January 2027", "Summit March 2027"],
};

export const CLIENTS: MockClient[] = [
  { slug: "avery", name: "Avery Fairbrook", cohort: "Summit January 2027", stepsDone: 6, stage: "submitted", kind: "Post-program", lastNote: "6 Dec", messages: 5, alsoWith: "Sasha Quinn" },
  { slug: "priya", name: "Priya Raman", cohort: "Summit January 2027", stepsDone: 5, stage: "in-progress", kind: "Post-program", answered: 32, lastNote: "4 Dec", messages: 2 },
  { slug: "jordan", name: "Jordan Pike", cohort: "Summit January 2027", stepsDone: 4, stage: "released", kind: "Pre-program", lastNote: "2 Dec", messages: 3, alsoWith: "Sasha Quinn" },
  { slug: "theo", name: "Theo Lindqvist", cohort: "Summit March 2027", stepsDone: 2, stage: "overdue", kind: "Pre-program", answered: 12, lastNote: "5 Dec", messages: 4 },
  { slug: "camille", name: "Camille Okafor", cohort: "Summit March 2027", stepsDone: 4, stage: "released", kind: "Pre-program", lastNote: "5 Dec", messages: 1 },
  { slug: "rafael", name: "Rafael Duarte", cohort: "Summit March 2027", stepsDone: 2, stage: "sent", kind: "Pre-program", lastNote: "None yet", messages: 0 },
];

export type Conversation = {
  with: string;
  role: string;
  about?: string;
  last: string;
  when: string;
  unread: boolean;
};

export const CONVERSATIONS: Conversation[] = [
  { with: "Sharon Toye", role: "Admin", about: "Avery Fairbrook", last: "Before you release Avery’s post-program report, shall we look at the Self-Mastery change together?", when: "2:14 PM", unread: true },
  { with: "Sasha Quinn", role: "Therapist", about: "Theo Lindqvist", last: "Theo mentioned he is travelling until Friday. I suggest one gentle reminder on Monday.", when: "11:02 AM", unread: true },
  { with: "Mike Ljubsa", role: "Admin", last: "The March cohort is confirmed. Six of your clients are now on the hub.", when: "Yesterday", unread: false },
  { with: "Sasha Quinn", role: "Therapist", about: "Jordan Pike", last: "Thank you. I have added my notes from our second conversation.", when: "2 Dec", unread: false },
];

export type Activity = {
  kind: "Note" | "Message" | "Report" | "Reminder" | "Assessment";
  text: string;
  client?: string;
  when: string;
};

export const ACTIVITY: Activity[] = [
  { kind: "Assessment", text: "Avery Fairbrook submitted the post-program assessment", client: "Avery Fairbrook", when: "Today, 9:40 AM" },
  { kind: "Message", text: "Sharon Toye wrote to you about Avery Fairbrook", client: "Avery Fairbrook", when: "Today, 2:14 PM" },
  { kind: "Note", text: "You added a note after your session with Avery", client: "Avery Fairbrook", when: "6 Dec" },
  { kind: "Reminder", text: "You sent Theo Lindqvist a survey reminder", client: "Theo Lindqvist", when: "5 Dec" },
  { kind: "Report", text: "You released Camille Okafor’s pre-program report", client: "Camille Okafor", when: "5 Dec" },
  { kind: "Note", text: "You added a note for Priya Raman", client: "Priya Raman", when: "4 Dec" },
];

export type Note = { author: string; role: string; when: string; text: string };

export const AVERY_NOTES: Note[] = [
  {
    author: "Morgan Ellis",
    role: "Coach",
    when: "6 Dec 2026, 4:30 PM",
    text: "Third coaching session. Avery is clearer about the shift from directing the executive team to drawing out their thinking, and wants to test it in the January planning offsite. We agreed to revisit delegation after the second immersion.",
  },
  {
    author: "Sasha Quinn",
    role: "Therapist",
    when: "3 Dec 2026, 10:15 AM",
    text: "Integration conversation following the first immersion. Avery spoke openly about the pace they set for themselves. Shared with Morgan so coaching can pick up the theme of rest and recovery.",
  },
  {
    author: "Morgan Ellis",
    role: "Coach",
    when: "28 Nov 2026, 2:00 PM",
    text: "Read the pre-program report together. Strongest in Purposeful Impact and Creative Problem Solving; Avery chose Enduring Resilience as the domain to work on through Summit.",
  },
];

export type Message = { from: string; role: string; when: string; text: string; mine?: boolean };

export const AVERY_MESSAGES: Message[] = [
  { from: "Sasha Quinn", role: "Therapist", when: "3 Dec, 10:20 AM", text: "I have added my notes from Tuesday. Rest and recovery came up several times; it may be worth bringing into your next session." },
  { from: "Morgan Ellis", role: "Coach", when: "3 Dec, 11:05 AM", text: "Thank you, Sasha. I will open with it on Friday.", mine: true },
  { from: "Sharon Toye", role: "Admin", when: "Today, 2:14 PM", text: "Before you release Avery’s post-program report, shall we look at the Self-Mastery change together? Thursday morning works for me." },
];
