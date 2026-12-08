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

export type Note = { id: number; subject: string; author: string; role: string; when: string; text: string };

const n = (id: number, subject: string, author: string, role: string, when: string, text: string): Note => ({ id, subject, author, role, when, text });

/** Twelve notes, newest first: enough to show how the library behaves once it fills up. */
export const AVERY_NOTES: Note[] = [
  n(12, "Post-program report: what to cover", "Morgan Ellis", "Coach", "8 Dec 2026, 11:20 AM", "Avery submitted the post-program assessment this morning. Before releasing it I want to walk through the Self-Mastery change with Sharon, then share it with Avery in our session on Friday so the conversation comes first and the report second."),
  n(11, "Coaching session 6: delegation in practice", "Morgan Ellis", "Coach", "6 Dec 2026, 4:30 PM", "Third session since the first immersion. Avery is clearer about the shift from directing the executive team to drawing out their thinking, and wants to test it in the January planning offsite. We agreed to revisit delegation after the second immersion."),
  n(10, "Integration conversation after the first immersion", "Sasha Quinn", "Therapist", "3 Dec 2026, 10:15 AM", "Avery spoke openly about the pace they set for themselves. Shared with Morgan so coaching can pick up the theme of rest and recovery."),
  n(9, "Board presentation: preparation", "Morgan Ellis", "Coach", "29 Nov 2026, 9:00 AM", "Avery asked for help framing the reorganisation for the board. We practised opening with purpose rather than the numbers; they felt noticeably steadier by the end."),
  n(8, "Reading the pre-program report together", "Morgan Ellis", "Coach", "28 Nov 2026, 2:00 PM", "Strongest in Purposeful Impact and Creative Problem Solving; Avery chose Enduring Resilience as the domain to work on through Summit."),
  n(7, "Preparation conversation before the immersion", "Sasha Quinn", "Therapist", "24 Nov 2026, 3:30 PM", "Talked through intentions for the first immersion. Avery would like to understand where their drive comes from and how to hold it more lightly."),
  n(6, "Intentions for Summit", "Morgan Ellis", "Coach", "20 Nov 2026, 10:00 AM", "Three intentions agreed: lead the executive team through questions, protect two evenings a week, and decide what to stop doing before the second immersion."),
  n(5, "Check-in with the coach", "Sharon Toye", "Admin", "14 Nov 2026, 1:15 PM", "Caught up with Morgan on Avery's progress. On track; no changes to the programme needed."),
  n(4, "Coaching session 2: the executive team", "Morgan Ellis", "Coach", "10 Nov 2026, 4:00 PM", "Mapped the executive team and where Avery spends their energy with each person. Two relationships stand out as draining; we will come back to them."),
  n(3, "First conversation", "Sasha Quinn", "Therapist", "5 Nov 2026, 11:00 AM", "Introductions and a first look at what Avery hopes for from Summit. Warm, curious and a little guarded about slowing down."),
  n(2, "Coaching session 1: getting to know Avery", "Morgan Ellis", "Coach", "30 Oct 2026, 3:00 PM", "Background, career story and the leadership moments Avery is proudest of. Agreed fortnightly sessions through the programme."),
  n(1, "Welcome and introductions", "Morgan Ellis", "Coach", "22 Oct 2026, 9:30 AM", "Introductory call after Avery joined. Explained how coaching and the assessments fit together; Avery will complete the pre-program survey this week."),
];

export type Message = { from: string; role: string; when: string; text: string; mine?: boolean };

export const AVERY_MESSAGES: Message[] = [
  { from: "Sasha Quinn", role: "Therapist", when: "3 Dec, 10:20 AM", text: "I have added my notes from Tuesday. Rest and recovery came up several times; it may be worth bringing into your next session." },
  { from: "Morgan Ellis", role: "Coach", when: "3 Dec, 11:05 AM", text: "Thank you, Sasha. I will open with it on Friday.", mine: true },
  { from: "Sharon Toye", role: "Admin", when: "Today, 2:14 PM", text: "Before you release Avery’s post-program report, shall we look at the Self-Mastery change together? Thursday morning works for me." },
];
