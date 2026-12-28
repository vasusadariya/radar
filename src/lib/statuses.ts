// Plain module (no drizzle imports) so client components can use it.
export const LEAD_STATUSES = [
  "NEW",
  "RESEARCHED",
  "CONTACTS_FOUND",
  "DRAFTED",
  "SENT",
  "REPLIED",
  "INTERVIEW",
  "OFFER",
  "DEAD",
  // MNC application track (appended so existing enum order is unchanged)
  "REFERRAL_ASKED",
  "REFERRED",
  "APPLIED",
  "ONLINE_TEST",
  "REJECTED",
  "GHOSTED",
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const STATUS_LABEL: Record<LeadStatus, string> = {
  NEW: "New",
  RESEARCHED: "Researched",
  CONTACTS_FOUND: "Contacts found",
  DRAFTED: "Drafted",
  SENT: "Sent",
  REPLIED: "Replied",
  INTERVIEW: "Interview",
  OFFER: "Offer",
  DEAD: "Dead",
  REFERRAL_ASKED: "Referral asked",
  REFERRED: "Referred",
  APPLIED: "Applied",
  ONLINE_TEST: "Online test",
  REJECTED: "Rejected",
  GHOSTED: "Ghosted",
};

/** Dot colour per stage (Tailwind classes), used on cards, selects and the board. */
export const STATUS_DOT: Record<LeadStatus, string> = {
  NEW: "bg-sky-500",
  RESEARCHED: "bg-indigo-500",
  CONTACTS_FOUND: "bg-violet-500",
  DRAFTED: "bg-amber-500",
  SENT: "bg-cyan-500",
  REPLIED: "bg-emerald-500",
  INTERVIEW: "bg-fuchsia-500",
  OFFER: "bg-lime-500",
  DEAD: "bg-zinc-400",
  REFERRAL_ASKED: "bg-orange-500",
  REFERRED: "bg-teal-500",
  APPLIED: "bg-blue-500",
  ONLINE_TEST: "bg-purple-500",
  REJECTED: "bg-red-500",
  GHOSTED: "bg-stone-400",
};

export type Track = "MNC" | "STARTUP";

/** Stages shown for each track, in board order. */
export const TRACK_STAGES: Record<Track, readonly LeadStatus[]> = {
  STARTUP: ["NEW", "RESEARCHED", "CONTACTS_FOUND", "DRAFTED", "SENT", "REPLIED", "INTERVIEW", "OFFER", "REJECTED", "DEAD"],
  MNC: ["NEW", "REFERRAL_ASKED", "REFERRED", "APPLIED", "ONLINE_TEST", "INTERVIEW", "OFFER", "REJECTED", "GHOSTED", "DEAD"],
};

export const trackOf = (source: string): Track => (source === "MNC" ? "MNC" : "STARTUP");

/** How far along a stage is; email updates only ever move an application forward (rejections always apply). */
export const STAGE_RANK: Record<LeadStatus, number> = {
  NEW: 0,
  RESEARCHED: 1,
  CONTACTS_FOUND: 2,
  DRAFTED: 3,
  REFERRAL_ASKED: 3,
  SENT: 4,
  REFERRED: 4,
  APPLIED: 5,
  REPLIED: 5,
  ONLINE_TEST: 6,
  INTERVIEW: 7,
  OFFER: 9,
  REJECTED: 8,
  GHOSTED: 8,
  DEAD: 8,
};
