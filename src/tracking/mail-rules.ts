import type { LeadStatus } from "@/lib/statuses";

/** Which emails Radar reads and what each kind of email means — pure, no database. */
export const MAIL_KINDS = ["APPLIED", "ONLINE_TEST", "INTERVIEW", "REJECTED", "OFFER", "OTHER"] as const;
export type MailKind = (typeof MAIL_KINDS)[number];

export const KIND_TO_STATUS: Partial<Record<MailKind, LeadStatus>> = {
  APPLIED: "APPLIED",
  ONLINE_TEST: "ONLINE_TEST",
  INTERVIEW: "INTERVIEW",
  REJECTED: "REJECTED",
  OFFER: "OFFER",
};

const SENDERS = [
  "myworkdayjobs.com",
  "myworkday.com",
  "oraclecloud.com",
  "taleo.net",
  "eightfold.ai",
  "successfactors.com",
  "icims.com",
  "greenhouse.io",
  "lever.co",
  "ashbyhq.com",
  "smartrecruiters.com",
  "darwinbox.in",
  "darwinbox.com",
  "avature.net",
  "hackerrank.com",
  "hackerearth.com",
  "codility.com",
  "mettl.com",
  "codesignal.com",
  "imocha.io",
  "hirepro.in",
  "superset.com",
];
const SUBJECT_WORDS = [
  '"your application"',
  '"application received"',
  '"thank you for applying"',
  '"thanks for applying"',
  '"application for"',
  "assessment",
  '"online test"',
  '"coding test"',
  "interview",
  '"next steps"',
  "offer",
  "unfortunately",
  '"not moving forward"',
  "shortlisted",
];

/** The Gmail search Radar runs (also used by tests). */
export function mailQuery(days = 3): string {
  return `newer_than:${days}d -from:me -in:chats (from:(${SENDERS.join(" OR ")}) OR subject:(${SUBJECT_WORDS.join(" OR ")}))`;
}

