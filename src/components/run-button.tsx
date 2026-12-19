"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, RotateCw, Zap } from "lucide-react";
import { runLead } from "@/app/outreach-actions";
import { useAction } from "@/lib/use-action";
import { startNavigation } from "./progress";
import { Spinner } from "./ui";

type Run = { runState: string; runStep?: string | null; runError?: string | null };

const STEPS = [
  { label: "Reading", match: /^(starting|reading)/i },
  { label: "Research", match: /^researching/i },
  { label: "Emails", match: /^finding emails/i },
  { label: "Drafting", match: /^drafting/i },
];

/**
 * Starts Easy Apply. While a run is in progress it polls a tiny status endpoint —
 * one request at a time, never overlapping — and refreshes the page only when the
 * step changes or the run finishes.
 */
export function RunButton({
  leadId,
  runState,
  runStep,
  runError,
  compact = false,
}: Readonly<{
  leadId: string;
  runState: string;
  runStep?: string | null;
  runError?: string | null;
  compact?: boolean;
}>) {
  const router = useRouter();
  const [pending, run] = useAction();
  const [live, setLive] = useState<Run>({ runState, runStep, runError });
  const lastKey = useRef(`${runState}|${runStep ?? ""}`);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [, tick] = useState(0);

  // Server props win when they change (e.g. after a refresh).
  useEffect(() => {
    setLive({ runState, runStep, runError });
    lastKey.current = `${runState}|${runStep ?? ""}`;
  }, [runState, runStep, runError]);

  const running = live.runState === "running";

  // elapsed-seconds counter so a long run never looks frozen
  useEffect(() => {
    if (!running || compact) return;
    setStartedAt((s) => s ?? Date.now());
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [running, compact]);

  useEffect(() => {
    if (!running || compact) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const res = await fetch(`/api/leads/${leadId}/status`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
        if (res.ok) {
          const s = (await res.json()) as Run;
          if (stopped) return;
          setLive(s);
          const key = `${s.runState}|${s.runStep ?? ""}`;
          if (key !== lastKey.current) {
            lastKey.current = key;
            router.refresh(); // new step or finished: pull the new people/drafts
            if (s.runState === "done") toast.success(s.runStep ? `Easy Apply finished — ${s.runStep}` : "Easy Apply finished — drafts are ready below");
            if (s.runState === "error") toast.error(`Easy Apply failed: ${s.runError ?? "unknown error"}`);
          }
          if (s.runState !== "running") return;
        }
      } catch {
        // transient network error: just try again
      }
      if (!stopped) timer = setTimeout(poll, 2500);
    };
    timer = setTimeout(poll, 1500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [running, compact, leadId, router]);

  const click = () =>
    run(
      async () => {
        const res = await runLead(leadId);
        if (res.error && res.error !== "Already running") return res;
        setLive({ runState: "running", runStep: "Starting", runError: null });
        setStartedAt(Date.now());
        if (compact) {
          startNavigation();
          router.push(`/leads/${leadId}`);
        }
        return {};
      },
      { success: "Easy Apply started" },
    );

  if (compact) {
    return (
      <button
        type="button"
        onClick={click}
        disabled={pending || running}
        className="btn-accent btn-sm h-8"
        title="Research → find people → find emails → draft (never sends on its own)"
      >
        {pending || running ? <Spinner className="h-3 w-3" /> : live.runState === "done" ? <RotateCw className="h-3.5 w-3.5" /> : <Zap className="h-3.5 w-3.5" />}
        {running ? "Running…" : live.runState === "done" ? "Run again" : "Easy Apply"}
      </button>
    );
  }

  const stepIdx = Math.max(0, STEPS.findIndex((s) => s.match.test(live.runStep ?? "")));
  const elapsed = startedAt ? Math.floor((Date.now() - startedAt) / 1000) : 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={click} disabled={pending || running} className="btn-accent h-10 px-4">
          {pending || running ? <Spinner /> : live.runState === "done" ? <RotateCw className="h-4 w-4" /> : <Zap className="h-4 w-4" />}
          {running ? "Running…" : live.runState === "done" ? "Run Easy Apply again" : "Run Easy Apply"}
        </button>
        {!running && live.runState === "done" && (
          <span className={`flex items-center gap-1.5 text-sm ${live.runStep ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}>
            {live.runStep ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
            {live.runStep ?? "Done — review the drafts below."}
          </span>
        )}
        {!running && live.runState === "error" && (
          <span className="flex items-center gap-1.5 text-sm text-red-600 dark:text-red-400">
            <AlertTriangle className="h-4 w-4" /> Failed: {live.runError}
          </span>
        )}
        {live.runState === "idle" && (
          <span className="text-xs text-muted">Research → find up to 3 people → find emails → draft. Nothing is sent until you click Send.</span>
        )}
      </div>

      {running && (
        <div className="animate-pop rounded-xl border border-line bg-surface-2/60 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 font-medium text-fg">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              {live.runStep ?? "Working…"}
            </span>
            <span className="tabular-nums text-muted">{elapsed}s · usually under a minute</span>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-1.5">
            {STEPS.map((s, i) => (
              <div key={s.label} className="space-y-1.5">
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                  <div
                    className={`h-full rounded-full bg-accent transition-all duration-700 ${i < stepIdx ? "w-full" : i === stepIdx ? "w-1/2 animate-pulse" : "w-0"}`}
                  />
                </div>
                <p className={`truncate text-[10px] ${i <= stepIdx ? "text-fg-2" : "text-muted"}`}>{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
