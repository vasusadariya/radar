"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { X } from "lucide-react";
import { setLeadStatus } from "@/app/actions";
import { useAction } from "@/lib/use-action";
import { startBusy } from "./progress";
import { Spinner } from "./ui";
import { STATUS_DOT, STATUS_LABEL, TRACK_STAGES, type LeadStatus, type Track } from "@/lib/statuses";

// ---------- list that can hide a card instantly (optimistic dismiss + undo) ----------

type Ctx = { hidden: Set<string>; hide: (id: string) => void; show: (id: string) => void };
const ListCtx = createContext<Ctx | null>(null);

export function LeadList({ children, className = "" }: { children: ReactNode; className?: string }) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const hide = useCallback((id: string) => setHidden((h) => new Set(h).add(id)), []);
  const show = useCallback(
    (id: string) =>
      setHidden((h) => {
        const n = new Set(h);
        n.delete(id);
        return n;
      }),
    [],
  );
  return (
    <ListCtx.Provider value={{ hidden, hide, show }}>
      <div className={className}>{children}</div>
    </ListCtx.Provider>
  );
}

/** Wraps one card: plays a slide-out when dismissed, then unmounts. */
export function LeadRow({ id, children }: { id: string; children: ReactNode }) {
  const ctx = useContext(ListCtx);
  const isHidden = ctx?.hidden.has(id) ?? false;
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!isHidden) return setGone(false);
    const t = setTimeout(() => setGone(true), 320);
    return () => clearTimeout(t);
  }, [isHidden]);
  if (gone) return null;
  return <div className={isHidden ? "leaving" : undefined}>{children}</div>;
}

export function DismissButton({ leadId, company, status }: { leadId: string; company: string; status: LeadStatus }) {
  const ctx = useContext(ListCtx);
  const [busy, setBusy] = useState(false);
  const dismiss = async () => {
    setBusy(true);
    ctx?.hide(leadId);
    const done = startBusy();
    try {
      await setLeadStatus(leadId, "DEAD");
      toast(`Dismissed ${company}`, {
        action: {
          label: "Undo",
          onClick: async () => {
            ctx?.show(leadId);
            const end = startBusy();
            try {
              await setLeadStatus(leadId, status);
              toast.success(`${company} is back`);
            } finally {
              end();
            }
          },
        },
      });
    } catch {
      ctx?.show(leadId);
      toast.error(`Couldn't dismiss ${company}. Try again.`);
    } finally {
      done();
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      onClick={dismiss}
      disabled={busy}
      className="btn-quiet btn-sm h-8 w-8 rounded-lg p-0"
      title="Dismiss (not interested)"
      aria-label={`Dismiss ${company}`}
    >
      {busy ? <Spinner className="h-3 w-3" /> : <X className="h-4 w-4" />}
    </button>
  );
}

// ---------- status picker ----------

export function StatusSelect({
  leadId,
  status,
  compact = false,
  track = "STARTUP",
}: {
  leadId: string;
  status: LeadStatus;
  compact?: boolean;
  track?: Track;
}) {
  const options = TRACK_STAGES[track].includes(status) ? TRACK_STAGES[track] : [status, ...TRACK_STAGES[track]];
  const [value, setValue] = useState<LeadStatus>(status);
  const [pending, run] = useAction();
  useEffect(() => setValue(status), [status]);

  return (
    <label
      className={`relative inline-flex items-center gap-2 rounded-lg border border-line bg-surface pr-2 pl-2.5 text-xs font-medium text-fg-2 transition-colors hover:border-line-strong ${
        compact ? "h-8" : "h-9"
      } ${pending ? "opacity-70" : ""}`}
    >
      {pending ? <Spinner className="h-2.5 w-2.5" /> : <span className={`h-2 w-2 rounded-full ${STATUS_DOT[value]}`} />}
      <span className="pointer-events-none">{STATUS_LABEL[value]}</span>
      <svg width="10" height="10" viewBox="0 0 10 10" className="pointer-events-none text-muted" aria-hidden>
        <path d="M2 4l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      <select
        aria-label="Status"
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value as LeadStatus;
          const prev = value;
          setValue(next); // instant
          run(() => setLeadStatus(leadId, next), { success: `Moved to ${STATUS_LABEL[next]}` }).then((r) => {
            if (r && typeof r === "object" && r.error) setValue(prev);
          });
        }}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        {options.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABEL[s]}
          </option>
        ))}
      </select>
    </label>
  );
}
