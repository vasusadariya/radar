CREATE TYPE "public"."ats_kind" AS ENUM('WORKDAY', 'ORACLE', 'EIGHTFOLD');--> statement-breakpoint
CREATE TYPE "public"."job_level" AS ENUM('INTERN_6M', 'INTERN', 'FRESHER', 'EXPERIENCED', 'UNKNOWN');--> statement-breakpoint
ALTER TYPE "public"."lead_source" ADD VALUE 'MNC';--> statement-breakpoint
CREATE TABLE "employers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"ats" "ats_kind" NOT NULL,
	"config" jsonb NOT NULL,
	"careers_url" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"baselined" boolean DEFAULT false NOT NULL,
	"last_checked_at" timestamp with time zone,
	"last_ok_at" timestamp with time zone,
	"last_error" text,
	"open_jobs" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employers_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "job_postings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employer_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"title" text NOT NULL,
	"location" text,
	"cities" text[] DEFAULT '{}' NOT NULL,
	"url" text NOT NULL,
	"posted_at" timestamp with time zone,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"description" text,
	"level" "job_level" DEFAULT 'UNKNOWN' NOT NULL,
	"experience_min" integer,
	"role_family" text,
	"fresher" boolean,
	"classify_reason" text,
	"classified_at" timestamp with time zone,
	"from_baseline" boolean DEFAULT false NOT NULL,
	"notified_at" timestamp with time zone,
	"saved_lead_id" uuid,
	"dismissed" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid,
	"channel" text NOT NULL,
	"status" text NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "job_postings" ADD CONSTRAINT "job_postings_employer_id_employers_id_fk" FOREIGN KEY ("employer_id") REFERENCES "public"."employers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_job_id_job_postings_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."job_postings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "job_postings_employer_ext" ON "job_postings" USING btree ("employer_id","external_id");--> statement-breakpoint
CREATE INDEX "job_postings_first_seen" ON "job_postings" USING btree ("first_seen_at");--> statement-breakpoint
ALTER TABLE "employers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "job_postings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Starter watch list. Every entry below was verified on 21 Dec 2026 by following a real Apply link
-- (Goldman Sachs' site code and Morgan Stanley's domain are best guesses; the Jobs page shows if they fail).
INSERT INTO "employers" ("name", "slug", "ats", "config", "careers_url") VALUES
  ('Visa', 'visa', 'WORKDAY', '{"host":"visa.wd5.myworkdayjobs.com","tenant":"visa","site":"Visa"}', 'https://visa.wd5.myworkdayjobs.com/Visa'),
  ('BlackRock', 'blackrock', 'WORKDAY', '{"host":"blackrock.wd1.myworkdayjobs.com","tenant":"blackrock","site":"BlackRock_Professional"}', 'https://careers.blackrock.com'),
  ('NatWest Group', 'natwest', 'WORKDAY', '{"host":"rbs.wd3.myworkdayjobs.com","tenant":"rbs","site":"RBS"}', 'https://jobs.natwestgroup.com'),
  ('Deutsche Bank', 'deutsche-bank', 'WORKDAY', '{"host":"db.wd3.myworkdayjobs.com","tenant":"db","site":"DBWebsite"}', 'https://careers.db.com'),
  ('Barclays', 'barclays', 'WORKDAY', '{"host":"barclays.wd3.myworkdayjobs.com","tenant":"barclays","site":"External_Career_Site_Barclays"}', 'https://search.jobs.barclays'),
  ('Mastercard', 'mastercard', 'WORKDAY', '{"host":"mastercard.wd1.myworkdayjobs.com","tenant":"mastercard","site":"CorporateCareers"}', 'https://careers.mastercard.com'),
  ('Adobe', 'adobe', 'WORKDAY', '{"host":"adobe.wd5.myworkdayjobs.com","tenant":"adobe","site":"external_experienced"}', 'https://careers.adobe.com'),
  ('Salesforce', 'salesforce', 'WORKDAY', '{"host":"salesforce.wd12.myworkdayjobs.com","tenant":"salesforce","site":"External_Career_Site"}', 'https://www.salesforce.com/company/careers/'),
  ('Citi', 'citi', 'WORKDAY', '{"host":"citi.wd5.myworkdayjobs.com","tenant":"citi","site":"2"}', 'https://jobs.citi.com'),
  ('JPMorgan Chase', 'jpmorgan', 'ORACLE', '{"host":"jpmc.fa.oraclecloud.com","site":"CX_1001"}', 'https://careers.jpmorgan.com'),
  ('Oracle', 'oracle', 'ORACLE', '{"host":"eeho.fa.us2.oraclecloud.com","site":"CX_45001","publicHost":"careers.oracle.com"}', 'https://careers.oracle.com'),
  ('American Express', 'amex', 'ORACLE', '{"host":"egug.fa.us2.oraclecloud.com","site":"CX_1","publicHost":"careers.americanexpress.com"}', 'https://careers.americanexpress.com'),
  ('Goldman Sachs', 'goldman-sachs', 'ORACLE', '{"host":"hdpc.fa.us2.oraclecloud.com","site":"LateralHiring"}', 'https://higher.gs.com'),
  ('Microsoft', 'microsoft', 'EIGHTFOLD', '{"host":"apply.careers.microsoft.com","domain":"microsoft.com"}', 'https://jobs.careers.microsoft.com'),
  ('Morgan Stanley', 'morgan-stanley', 'EIGHTFOLD', '{"host":"morganstanley.eightfold.ai","domain":"morganstanley.com"}', 'https://www.morganstanley.com/careers')
ON CONFLICT ("slug") DO NOTHING;
