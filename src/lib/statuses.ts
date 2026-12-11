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
};
