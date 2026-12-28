import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

export const leadSource = pgEnum("lead_source", ["POST", "FUNDING", "MANUAL", "MNC"]);

import { LEAD_STATUSES } from "../lib/statuses";
export { LEAD_STATUSES, type LeadStatus } from "../lib/statuses";
export const leadStatus = pgEnum("lead_status", LEAD_STATUSES);

export const emailSource = pgEnum("email_source", [
  "PATTERN",
  "APOLLO",
  "HUNTER",
  "PROSPEO",
  "SIGNALHIRE",
  "MANUAL",
]);
export const direction = pgEnum("direction", ["OUT", "IN"]);
export const attachMode = pgEnum("attach_mode", ["ATTACH", "LINK", "NONE"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).defaultNow().notNull();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date());

export const companies = pgTable("companies", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  // lowercased, punctuation-stripped name used for dedupe across feeds
  nameKey: text("name_key").notNull().unique(),
  domain: text("domain"),
  description: text("description"),
  sector: text("sector"),
  geo: text("geo"),
  fundingRound: text("funding_round"),
  fundingAmount: text("funding_amount"),
  investors: text("investors"),
  fundingDate: timestamp("funding_date", { withTimezone: true }),
  sourceUrl: text("source_url"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    source: leadSource("source").notNull(),
    title: text("title").notNull(), // one-line headline shown on the card
    roleGuess: text("role_guess"),
    postUrl: text("post_url"),
    postAuthor: text("post_author"),
    postAgeAtCapture: integer("post_age_hours"),
    likesAtCapture: integer("likes_at_capture"),
    score: integer("score").default(0).notNull(),
    scoreReason: text("score_reason"),
    status: leadStatus("status").default("NEW").notNull(),
    brief: text("brief"),
    notes: text("notes"),
    // Tracking (Phase 2)
    jobPostingId: uuid("job_posting_id"),
    jobRef: text("job_ref"), // the company's job ID, e.g. REF092028W
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    nextStep: text("next_step"), // e.g. "HackerRank test", "Interview round 1"
    nextStepAt: timestamp("next_step_at", { withTimezone: true }),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }),
    // Easy Apply run state: idle | running | done | error. runStep is the human-readable current step.
    runState: text("run_state").default("idle").notNull(),
    runStep: text("run_step"),
    runError: text("run_error"),
    runStartedAt: timestamp("run_started_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("leads_status_idx").on(t.status), index("leads_created_idx").on(t.createdAt)],
);

export const contacts = pgTable("contacts", {
  id: uuid("id").defaultRandom().primaryKey(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => companies.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  title: text("title"),
  linkedinUrl: text("linkedin_url"),
  email: text("email"),
  emailSource: emailSource("email_source"),
  emailVerified: boolean("email_verified").default(false).notNull(),
  foundVia: text("found_via"), // where the person was found (article, post, website)
  createdAt: createdAt(),
});

// Small key/value store for app state (e.g. when replies were last checked).
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value"),
  updatedAt: updatedAt(),
});

// OAuth connections (one row per provider). Tokens are AES-GCM encrypted with AUTH_SECRET.
export const integrations = pgTable("integrations", {
  provider: text("provider").primaryKey(), // "google"
  accountEmail: text("account_email"),
  refreshTokenEnc: text("refresh_token_enc").notNull(),
  scopes: text("scopes"),
  updatedAt: updatedAt(),
});

export const resumes = pgTable("resumes", {
  id: uuid("id").defaultRandom().primaryKey(),
  label: text("label").notNull(),
  storagePath: text("storage_path").notNull(), // path in the Supabase Storage "resumes" bucket
  fileName: text("file_name").notNull(),
  targetRoles: text("target_roles").array().default([]).notNull(),
  isDefault: boolean("is_default").default(false).notNull(),
  createdAt: createdAt(),
});

export const messages = pgTable("messages", {
  id: uuid("id").defaultRandom().primaryKey(),
  leadId: uuid("lead_id")
    .notNull()
    .references(() => leads.id, { onDelete: "cascade" }),
  contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "set null" }),
  direction: direction("direction").default("OUT").notNull(),
  gmailThreadId: text("gmail_thread_id"),
  gmailDraftId: text("gmail_draft_id"),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  resumeId: uuid("resume_id").references(() => resumes.id, { onDelete: "set null" }),
  attachOrLink: attachMode("attach_or_link").default("ATTACH").notNull(),
  isFollowUp: boolean("is_follow_up").default(false).notNull(),
  // RFC 822 Message-ID this message replies to (keeps follow-ups in the same Gmail thread).
  inReplyTo: text("in_reply_to"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const events = pgTable(
  "events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    // CAPTURED | SCORED | STATUS_CHANGED | RESEARCHED | EMAIL_FOUND | DRAFTED | SENT | REPLIED ...
    type: text("type").notNull(),
    meta: jsonb("meta"),
    at: timestamp("at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("events_lead_idx").on(t.leadId, t.at), index("events_type_idx").on(t.type, t.at)],
);

// Every RSS item ever seen, so the worker never pays for an LLM call on the same link twice.
export const feedItems = pgTable("feed_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  url: text("url").notNull().unique(),
  feed: text("feed").notNull(),
  title: text("title").notNull(),
  isFunding: boolean("is_funding").default(false).notNull(),
  createdAt: createdAt(),
});

// Singleton row (id = "me"): who you are and what you're looking for.
// Read by the scorer and (Phase 2) the email drafter on every run.
export const profile = pgTable("profile", {
  id: text("id").primaryKey().default("me"),
  fullName: text("full_name").default("").notNull(),
  headline: text("headline").default("").notNull(),
  bio: text("bio").default("").notNull(),
  proofPoints: text("proof_points").default("").notNull(), // one per line
  targetRoles: text("target_roles").array().default([]).notNull(),
  primaryRole: text("primary_role").default("").notNull(),
  employmentTypes: text("employment_types").array().default([]).notNull(), // INTERNSHIP_6M | FULL_TIME
  leadWith: text("lead_with").default("").notNull(),
  earliestStart: text("earliest_start").default("").notNull(),
  locations: text("locations").default("").notNull(),
  remoteOk: boolean("remote_ok").default(true).notNull(),
  stages: text("stages").array().default([]).notNull(), // PRE_SEED | SEED | SERIES_A | SERIES_B_PLUS | PUBLIC
  skipSectors: text("skip_sectors").default("").notNull(),
  stackStrengths: text("stack_strengths").default("").notNull(),
  compFloor: text("comp_floor").default("").notNull(), // used only to skip leads, never written into an email
  githubUrl: text("github_url").default("").notNull(),
  portfolioUrl: text("portfolio_url").default("").notNull(),
  linkedinUrl: text("linkedin_url").default("").notNull(),
  emailTone: text("email_tone").default("").notNull(),
  exampleEmails: text("example_emails").default("").notNull(),
  updatedAt: updatedAt(),
});

export const companiesRelations = relations(companies, ({ many }) => ({
  leads: many(leads),
  contacts: many(contacts),
}));
export const leadsRelations = relations(leads, ({ one, many }) => ({
  company: one(companies, { fields: [leads.companyId], references: [companies.id] }),
  events: many(events),
  messages: many(messages),
}));
export const contactsRelations = relations(contacts, ({ one, many }) => ({
  company: one(companies, { fields: [contacts.companyId], references: [companies.id] }),
  messages: many(messages),
}));
export const messagesRelations = relations(messages, ({ one }) => ({
  lead: one(leads, { fields: [messages.leadId], references: [leads.id] }),
  contact: one(contacts, { fields: [messages.contactId], references: [contacts.id] }),
  resume: one(resumes, { fields: [messages.resumeId], references: [resumes.id] }),
}));
export const eventsRelations = relations(events, ({ one }) => ({
  lead: one(leads, { fields: [events.leadId], references: [leads.id] }),
}));

export type Company = typeof companies.$inferSelect;
export type Lead = typeof leads.$inferSelect;
export type Profile = typeof profile.$inferSelect;
export type Resume = typeof resumes.$inferSelect;

// ---------------------------------------------------------------------------
// MNC job watcher
// ---------------------------------------------------------------------------

export const atsKind = pgEnum("ats_kind", ["WORKDAY", "ORACLE", "EIGHTFOLD"]);
export const jobLevel = pgEnum("job_level", ["INTERN_6M", "INTERN", "FRESHER", "EXPERIENCED", "UNKNOWN"]);

/** A big company whose careers site Radar watches. Shared catalog (not per-user). */
export const employers = pgTable("employers", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  ats: atsKind("ats").notNull(),
  // reader config, e.g. {host, tenant, site} for Workday; cached India filter lives here too
  config: jsonb("config").$type<Record<string, unknown>>().notNull(),
  careersUrl: text("careers_url"),
  enabled: boolean("enabled").default(true).notNull(),
  baselined: boolean("baselined").default(false).notNull(), // first scan done (no alerts for pre-existing jobs)
  lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
  lastOkAt: timestamp("last_ok_at", { withTimezone: true }),
  lastError: text("last_error"),
  openJobs: integer("open_jobs"), // India total reported by the site
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** One job posting, stored once and shared by everyone who matches it. */
export const jobPostings = pgTable(
  "job_postings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    employerId: uuid("employer_id")
      .notNull()
      .references(() => employers.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    title: text("title").notNull(),
    location: text("location"),
    cities: text("cities").array().notNull().default([]),
    url: text("url").notNull(),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).defaultNow().notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
    description: text("description"),
    level: jobLevel("level").default("UNKNOWN").notNull(),
    experienceMin: integer("experience_min"),
    roleFamily: text("role_family"),
    fresher: boolean("fresher"), // null = not classified yet
    classifyReason: text("classify_reason"),
    classifiedAt: timestamp("classified_at", { withTimezone: true }),
    fromBaseline: boolean("from_baseline").default(false).notNull(),
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
    savedLeadId: uuid("saved_lead_id"),
    dismissed: boolean("dismissed").default(false).notNull(),
  },
  (t) => [
    uniqueIndex("job_postings_employer_ext").on(t.employerId, t.externalId),
    index("job_postings_first_seen").on(t.firstSeenAt),
  ],
);

/** Every alert sent (or held for the morning digest) — also stops duplicates. */
export const notifications = pgTable("notifications", {
  id: uuid("id").defaultRandom().primaryKey(),
  jobId: uuid("job_id").references(() => jobPostings.id, { onDelete: "cascade" }),
  channel: text("channel").notNull(), // telegram | push | digest
  status: text("status").notNull(), // sent | failed | deferred
  error: text("error"),
  createdAt: createdAt(),
});

export const employersRelations = relations(employers, ({ many }) => ({ jobs: many(jobPostings) }));
export const jobPostingsRelations = relations(jobPostings, ({ one }) => ({
  employer: one(employers, { fields: [jobPostings.employerId], references: [employers.id] }),
}));

export type Employer = typeof employers.$inferSelect;
export type JobPosting = typeof jobPostings.$inferSelect;

// ---------------------------------------------------------------------------
// Application tracking
// ---------------------------------------------------------------------------

/** Each job-related email Radar read, what it decided, and which application it updated. */
export const mailEvents = pgTable(
  "mail_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    gmailId: text("gmail_id").notNull(),
    threadId: text("thread_id"),
    fromAddr: text("from_addr"),
    subject: text("subject"),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    kind: text("kind").notNull(), // APPLIED | ONLINE_TEST | INTERVIEW | REJECTED | OFFER | OTHER
    company: text("company"),
    jobTitle: text("job_title"),
    jobRef: text("job_ref"),
    eventAt: timestamp("event_at", { withTimezone: true }), // test deadline / interview time
    summary: text("summary"),
    confidence: integer("confidence"), // 0-100
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    status: text("status").notNull(), // applied | review | ignored
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("mail_events_gmail_id").on(t.gmailId)],
);

/** Reminders already sent, so each one goes out once. */
export const reminders = pgTable(
  "reminders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    leadId: uuid("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    dueKey: text("due_key").notNull(), // what the reminder was about (date or stage), for de-duplication
    sentAt: timestamp("sent_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("reminders_unique").on(t.leadId, t.kind, t.dueKey)],
);

export type MailEvent = typeof mailEvents.$inferSelect;
