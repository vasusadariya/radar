import { and, desc, eq, gte, ne, or } from "drizzle-orm";
import { db, companies, leads } from "@/db";
import Link from "next/link";
import { Kanban, type KanbanCard } from "@/components/kanban";
import { PageHeader } from "@/components/page-header";
import { TRACK_STAGES, trackOf, type Track } from "@/lib/statuses";

export const dynamic = "force-dynamic";

export default async function PipelinePage({ searchParams }: { searchParams: Promise<{ track?: string }> }) {
  const track: Track = (await searchParams).track === "mnc" ? "MNC" : "STARTUP";
  // Dead cards only from the last 14 days so the column doesn't grow forever.
  const deadCutoff = new Date(Date.now() - 14 * 86_400_000);
  const rows = await db
    .select({
      id: leads.id,
      status: leads.status,
      title: leads.title,
      score: leads.score,
      source: leads.source,
      company: companies.name,
    })
    .from(leads)
    .innerJoin(companies, eq(leads.companyId, companies.id))
    .where(or(ne(leads.status, "DEAD"), and(eq(leads.status, "DEAD"), gte(leads.updatedAt, deadCutoff))))
    .orderBy(desc(leads.score), desc(leads.createdAt))
    .limit(500);

  const cards = rows.filter((r) => trackOf(r.source) === track) as KanbanCard[];
  const tab = (t: Track, label: string) => (
    <Link
      href={t === "MNC" ? "/pipeline?track=mnc" : "/pipeline"}
      className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-all active:scale-95 ${track === t ? "bg-fg text-bg shadow-card" : "text-muted hover:text-fg"}`}
    >
      {label}
    </Link>
  );
  return (
    <div>
      <PageHeader
        title="Pipeline"
        subtitle={`${cards.filter((r) => r.status !== "DEAD").length} active. Drag a card to move it; emails and Easy Apply move them automatically.`}
        actions={
          <div className="flex rounded-xl border border-line bg-surface p-1 shadow-card">
            {tab("STARTUP", "Startups")}
            {tab("MNC", "MNC applications")}
          </div>
        }
      />
      <Kanban cards={cards} stages={TRACK_STAGES[track]} />
    </div>
  );
}
