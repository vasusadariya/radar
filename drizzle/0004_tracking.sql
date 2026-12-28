ALTER TYPE "public"."lead_status" ADD VALUE 'REFERRAL_ASKED';--> statement-breakpoint
ALTER TYPE "public"."lead_status" ADD VALUE 'REFERRED';--> statement-breakpoint
ALTER TYPE "public"."lead_status" ADD VALUE 'APPLIED';--> statement-breakpoint
ALTER TYPE "public"."lead_status" ADD VALUE 'ONLINE_TEST';--> statement-breakpoint
ALTER TYPE "public"."lead_status" ADD VALUE 'REJECTED';--> statement-breakpoint
ALTER TYPE "public"."lead_status" ADD VALUE 'GHOSTED';--> statement-breakpoint
CREATE TABLE "mail_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gmail_id" text NOT NULL,
	"thread_id" text,
	"from_addr" text,
	"subject" text,
	"received_at" timestamp with time zone,
	"kind" text NOT NULL,
	"company" text,
	"job_title" text,
	"job_ref" text,
	"event_at" timestamp with time zone,
	"summary" text,
	"confidence" integer,
	"lead_id" uuid,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reminders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lead_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"due_key" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "job_posting_id" uuid;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "job_ref" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "applied_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "next_step" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "next_step_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "last_activity_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mail_events" ADD CONSTRAINT "mail_events_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "mail_events_gmail_id" ON "mail_events" USING btree ("gmail_id");--> statement-breakpoint
CREATE UNIQUE INDEX "reminders_unique" ON "reminders" USING btree ("lead_id","kind","due_key");--> statement-breakpoint
ALTER TABLE "mail_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "reminders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Existing leads saved from the Jobs page: carry the job ID over.
UPDATE "leads" SET "job_ref" = substring("title" from '\(([^()]+)\)$') WHERE "source" = 'MNC' AND "job_ref" IS NULL;
