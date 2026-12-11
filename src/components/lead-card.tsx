import { ArrowUpRight, Globe, Sparkles } from "lucide-react";
import type { Company, Lead } from "@/db/schema";
import { SOURCE_LABEL, SOURCE_STYLE, scoreStyle, timeAgo } from "@/lib/format";
import { DismissButton, StatusSelect } from "./status-select";
import { RunButton } from "./run-button";
import { ScoreRing } from "./score-ring";
import { QuickLink } from "./ui";

export function ScoreBadge({ score }: { score: number }) {
  return (
    <span className={`${scoreStyle(score)} tabular-nums`} title="Fit score (0–100)">
      {score}
    </span>
  );
}

export function LeadCard({ lead, company }: { lead: Lead; company: Company }) {
  const details = [company.fundingRound, company.fundingAmount, company.sector, company.geo].filter(Boolean);
  const href = `/leads/${lead.id}`;
  return (
    <article className="card card-hover group p-4 sm:p-5">
      <div className="flex items-start gap-3.5">
        <ScoreRing score={lead.score} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <QuickLink href={href} className="truncate text-[15px] font-semibold text-fg decoration-accent/50 underline-offset-4 hover:underline">
              {company.name}
            </QuickLink>
            <span className={SOURCE_STYLE[lead.source]}>{SOURCE_LABEL[lead.source]}</span>
            <span className="text-xs text-muted">{timeAgo(lead.createdAt)}</span>
          </div>
          <p className="mt-0.5 text-sm text-fg-2">{lead.title}</p>
          {company.description && <p className="mt-1.5 line-clamp-2 text-sm text-muted">{company.description}</p>}
          {details.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {details.map((d) => (
                <span key={d} className="chip-neutral">
                  {d}
                </span>
              ))}
            </div>
          )}
          {lead.scoreReason && (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-muted">
              <Sparkles className="mt-px h-3.5 w-3.5 shrink-0 text-accent" />
              <span className="line-clamp-2">{lead.scoreReason}</span>
            </p>
          )}
        </div>
        <div className="hidden items-center gap-1 sm:flex">
          <StatusSelect leadId={lead.id} status={lead.status} compact />
          {lead.status !== "DEAD" && <DismissButton leadId={lead.id} company={company.name} status={lead.status} />}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3.5">
        <RunButton leadId={lead.id} runState={lead.runState} compact />
        <QuickLink href={href} className="btn-ghost btn-sm h-8">
          Open
        </QuickLink>
        {lead.postUrl && (
          <a href={lead.postUrl} target="_blank" rel="noreferrer" className="btn-quiet btn-sm h-8">
            Post <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        )}
        {company.domain && (
          <a href={`https://${company.domain}`} target="_blank" rel="noreferrer" className="btn-quiet btn-sm h-8 max-w-[45%] sm:max-w-none">
            <Globe className="h-3.5 w-3.5" />
            <span className="truncate">{company.domain}</span>
          </a>
        )}
        <div className="ml-auto flex items-center gap-1 sm:hidden">
          <StatusSelect leadId={lead.id} status={lead.status} compact />
          {lead.status !== "DEAD" && <DismissButton leadId={lead.id} company={company.name} status={lead.status} />}
        </div>
      </div>
    </article>
  );
}
