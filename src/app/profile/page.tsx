import { desc } from "drizzle-orm";
import { db, resumes } from "@/db";
import { getProfile } from "@/lib/profile";
import { storageConfigured } from "@/lib/storage";
import { gmailAccount, googleConfigured, grantedScopes, SHEETS_SCOPE } from "@/lib/gmail";
import { GmailCard } from "./gmail-card";
import { ProfileForm } from "./profile-form";
import { ResumeManager } from "./resume-manager";
import { PageHeader } from "@/components/page-header";

export const dynamic = "force-dynamic";

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ gmail?: string; detail?: string }>;
}) {
  const sp = await searchParams;
  const [profile, resumeRows, gmail] = await Promise.all([
    getProfile(),
    db.select().from(resumes).orderBy(desc(resumes.isDefault), desc(resumes.createdAt)),
    gmailAccount(),
  ]);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Profile"
        subtitle="The scorer reads this on every lead, and the email drafter does too. Change an answer and Radar re-tunes what it surfaces."
      />
      <GmailCard account={gmail} configured={googleConfigured()} status={sp.gmail} detail={sp.detail} needsSheets={Boolean(gmail) && !(await grantedScopes()).includes(SHEETS_SCOPE)} />
      <ResumeManager resumes={resumeRows} storageReady={storageConfigured()} />
      <ProfileForm profile={profile} />
    </div>
  );
}
