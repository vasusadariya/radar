"use client";

import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { setLeadStatus } from "@/app/actions";
import { STATUS_DOT, STATUS_LABEL, type LeadStatus } from "@/lib/statuses";
import { startBusy } from "./progress";
import { QuickLink } from "./ui";

export type KanbanCard = {
  id: string;
  status: LeadStatus;
  company: string;
  title: string;
  score: number;
  source: "FUNDING" | "POST" | "MANUAL" | "MNC";
};

const SOURCE_DOT = { FUNDING: "bg-violet-500", POST: "bg-sky-500", MANUAL: "bg-zinc-400", MNC: "bg-emerald-500" } as const;

function scoreTone(score: number): string {
  if (score >= 75) return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300";
  if (score >= 50) return "bg-amber-500/10 text-amber-600 dark:text-amber-300";
  return "bg-surface-2 text-muted";
}

export function Kanban({ cards, stages }: { cards: KanbanCard[]; stages: readonly LeadStatus[] }) {
  const [, start] = useTransition();
  const [optimistic, move] = useOptimistic(cards, (state, { id, status }: { id: string; status: LeadStatus }) =>
    state.map((c) => (c.id === id ? { ...c, status } : c)),
  );
  const [over, setOver] = useState<LeadStatus | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [landed, setLanded] = useState<string | null>(null);

  const drop = (status: LeadStatus, id: string) => {
    setOver(null);
    setDragging(null);
    const card = optimistic.find((c) => c.id === id);
    if (!card || card.status === status) return;
    setLanded(id);
    setTimeout(() => setLanded((l) => (l === id ? null : l)), 600);
    start(async () => {
      move({ id, status });
      const done = startBusy();
      try {
        await setLeadStatus(id, status);
        toast.success(`${card.company} → ${STATUS_LABEL[status]}`);
      } catch {
        toast.error(`Couldn't move ${card.company}. Try again.`);
      } finally {
        done();
      }
    });
  };

  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
      <div className="flex min-w-max gap-3">
        {stages.map((status) => {
          const col = optimistic.filter((c) => c.status === status);
          const isOver = over === status;
          return (
            <section
              key={status}
              onDragOver={(e) => {
                e.preventDefault();
                if (over !== status) setOver(status);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((s) => (s === status ? null : s));
              }}
              onDrop={(e) => drop(status, e.dataTransfer.getData("text/plain"))}
              className={`flex w-64 shrink-0 flex-col rounded-2xl border p-2 transition-all duration-200 ${
                isOver ? "scale-[1.01] border-accent/60 bg-accent-soft shadow-glow" : "border-line bg-surface-2/50"
              } ${status === "DEAD" ? "opacity-70" : ""}`}
            >
              <header className="flex items-center gap-2 px-2 py-1.5 text-xs font-semibold text-fg-2">
                <span className={`h-2 w-2 rounded-full ${STATUS_DOT[status]}`} />
                {STATUS_LABEL[status]}
                <span className="ml-auto rounded-full bg-surface px-1.5 tabular-nums text-muted ring-1 ring-line">{col.length}</span>
              </header>
              <div className="mt-1 flex min-h-28 flex-col gap-2">
                {col.map((c) => (
                  <div
                    key={c.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", c.id);
                      e.dataTransfer.effectAllowed = "move";
                      setDragging(c.id);
                    }}
                    onDragEnd={() => {
                      setDragging(null);
                      setOver(null);
                    }}
                    className={`group cursor-grab rounded-xl border border-line bg-surface p-3 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-pop active:cursor-grabbing ${
                      dragging === c.id ? "rotate-2 opacity-40" : ""
                    } ${landed === c.id ? "animate-pop ring-2 ring-accent/50" : ""}`}
                  >
                    <div className="flex items-center gap-2">
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${SOURCE_DOT[c.source]}`} title={c.source} />
                      <QuickLink href={`/leads/${c.id}`} className="truncate text-sm font-medium text-fg hover:underline">
                        {c.company}
                      </QuickLink>
                      <span
                        className={`ml-auto rounded-md px-1.5 text-[11px] font-semibold tabular-nums ${scoreTone(c.score)}`}
                      >
                        {c.score}
                      </span>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs text-muted">{c.title}</p>
                  </div>
                ))}
                {col.length === 0 && (
                  <div className={`grid flex-1 place-items-center rounded-xl border border-dashed text-xs text-muted transition-colors ${isOver ? "border-accent/60" : "border-line"}`}>
                    Drop here
                  </div>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
