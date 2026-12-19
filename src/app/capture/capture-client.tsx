"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { analyzeCapture, saveCapture, type Analysis } from "@/app/capture-actions";
import { bookmarkletSource } from "@/lib/bookmarklet";
import type { CapturePayload } from "@/lib/capture";

function readHash(): CapturePayload | null {
  if (typeof window === "undefined" || window.location.hash.length < 2) return null;
  try {
    return JSON.parse(decodeURIComponent(window.location.hash.slice(1)));
  } catch {
    return null;
  }
}

function ageLabel(h: number | null) {
  if (h === null) return "age unknown";
  if (h < 1) return "just now";
  if (h < 48) return `${h}h old`;
  return `${Math.round(h / 24)}d old`;
}

export function CaptureClient() {
  const [payload, setPayload] = useState<CapturePayload | null>(null);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    const read = () => {
      setPayload(readHash());
      setChecked(true);
    };
    read();
    // Clicking the button again while this tab is open only changes the hash.
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  if (!checked) return null;
  return payload ? <Review key={payload.u + payload.t.length} payload={payload} /> : <Install />;
}

function Install() {
  const linkRef = useRef<HTMLAnchorElement>(null);
  // React refuses javascript: hrefs in JSX, so the bookmarklet is set on the DOM node directly.
  useEffect(() => {
    if (linkRef.current) linkRef.current.setAttribute("href", bookmarkletSource(window.location.origin));
  }, []);
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px]">Capture hiring posts</h1>
        <p className="text-sm text-muted">
          One click on a LinkedIn or X post saves it as a lead. Radar never logs in to or scrapes those sites; the button only
          reads the post you&apos;re looking at.
        </p>
      </div>
      <section className="card space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="section-title text-[15px]">1. Install the Chrome extension (recommended)</h2>
            <p className="text-sm text-muted">
              Adds a green <b>Radar</b> button to every LinkedIn and X post — no text selecting needed.
            </p>
          </div>
          <a href="/radar-extension.zip" download className="btn-primary">
            Download extension
          </a>
        </div>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-fg-2">
          <li>Unzip the download into a folder you&apos;ll keep (e.g. Documents/radar-extension).</li>
          <li>
            Open <code className="rounded-md bg-surface-2 px-1.5 font-mono text-xs">chrome://extensions</code> and switch on <b>Developer mode</b> (top right).
          </li>
          <li>
            Click <b>Load unpacked</b> and pick that folder. Pin Radar from the puzzle-piece menu.
          </li>
        </ol>
        <p className="text-xs text-muted">
          Also works by selecting text and pressing Alt + Shift + R, or right-click → Save to Radar on any site. It can only read
          LinkedIn and X pages, and only sends a post when you click.
        </p>
      </section>
      <section className="card space-y-4 p-5 sm:p-6">
        <h2 className="section-title text-[15px]">Or: the bookmark button (no install)</h2>
        <p className="text-sm text-muted">
          Show your bookmarks bar (Ctrl/⌘ + Shift + B), then drag this button onto it:
        </p>
        <a
          ref={linkRef}
          onClick={(e) => e.preventDefault()}
          className="btn-primary cursor-grab"
          title="Drag me to your bookmarks bar"
        >
          ● Save to Radar
        </a>
      </section>
      <section className="card space-y-2 p-5">
        <h2 className="section-title text-[15px]">2. Use it</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-fg-2">
          <li>On LinkedIn, search &quot;hiring&quot; + your role, sorted by <b>Latest</b>. On X, search the same and pick <b>Latest</b>.</li>
          <li>Find a post under a day old with under 100 likes — that&apos;s the window to be early.</li>
          <li>
            Click the post&apos;s green <b>Radar</b> button (extension), or select a bit of its text and click <b>Save to Radar</b>
            (bookmark).
          </li>
          <li>A Radar tab opens: check what the AI read, then <b>Save &amp; Run</b> to research the company and draft an email to the poster.</li>
        </ol>
        <p className="text-xs text-muted">
          Per the playbook: don&apos;t DM and don&apos;t fill the form. Easy Apply emails the poster directly in under 5 lines.
        </p>
      </section>
    </div>
  );
}

function Review({ payload }: { readonly payload: CapturePayload }) {
  const router = useRouter();
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const [form, setForm] = useState({ company: "", website: "", role: "", posterName: "", posterTitle: "" });

  useEffect(() => {
    let cancelled = false;
    analyzeCapture(payload).then((r) => {
      if (cancelled) return;
      if (r.error || !r.analysis) return setError(r.error ?? "Analysis failed");
      const a = r.analysis;
      setAnalysis(a);
      setForm({
        company: a.company ?? "",
        website: a.companyWebsite ?? "",
        role: a.role ?? "",
        posterName: a.posterName || payload.a || "",
        posterTitle: a.posterTitle || payload.at || "",
      });
    });
    return () => {
      cancelled = true;
    };
  }, [payload]);

  const save = (run: boolean) =>
    start(async () => {
      setError(null);
      const r = await saveCapture({
        payload,
        ...form,
        fit: Math.max(0, Math.min(100, analysis?.fit ?? 50)),
        reason: analysis?.reason ?? undefined,
        run,
      });
      if (r.error || !r.leadId) return setError(r.error ?? "Save failed");
      history.replaceState(null, "", "/capture"); // don't re-save on refresh
      router.push(`/leads/${r.leadId}`);
    });

  const fresh = analysis?.ageHours !== null && analysis?.ageHours !== undefined && analysis.ageHours <= 24;
  const quiet = analysis?.likes !== null && analysis?.likes !== undefined && analysis.likes < 100;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px]">Save hiring post</h1>
        <a href={payload.u} target="_blank" rel="noreferrer" className="text-sm text-muted underline">
          {payload.s === "linkedin" ? "LinkedIn" : payload.s === "x" ? "X" : "Source"} post ↗
        </a>
      </div>

      <blockquote className="card max-h-48 overflow-auto whitespace-pre-line p-4 text-sm text-fg-2">{payload.t}</blockquote>

      {!analysis && !error && (
        <p className="flex items-center gap-2 text-sm text-muted">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-line-strong border-t-accent" /> Reading the post…
        </p>
      )}

      {analysis && (
        <section className="card space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {analysis.isHiring ? (
              <span className="chip-green">Hiring post</span>
            ) : (
              <span className="chip-amber">Doesn&apos;t look like a hiring post</span>
            )}
            <span className={fresh ? "chip-green" : "chip-neutral"}>
              {ageLabel(analysis.ageHours)}
            </span>
            <span className={quiet ? "chip-green" : "chip-neutral"}>
              {analysis.likes === null ? "likes unknown" : `${analysis.likes} likes`}
            </span>
            <span className="chip-neutral">fit {analysis.fit ?? "?"}</span>
            {analysis.posterWorksThere === false && (
              <span className="chip-amber">Poster may be a recruiter/reposter</span>
            )}
          </div>
          {analysis.reason && <p className="text-sm italic text-muted">{analysis.reason}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["company", "Company *"],
                ["website", "Website"],
                ["role", "Role"],
                ["posterName", "Posted by"],
                ["posterTitle", "Poster's title"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className={k === "role" ? "sm:col-span-2" : ""}>
                <span className="label">{label}</span>
                <input className="input" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn-primary" disabled={saving || !form.company} onClick={() => save(true)}>
              {saving ? "Saving…" : "Save & Run Easy Apply"}
            </button>
            <button className="btn-ghost" disabled={saving || !form.company} onClick={() => save(false)}>
              Save only
            </button>
            <Link href="/" className="ml-auto text-sm text-muted underline">
              Skip
            </Link>
          </div>
        </section>
      )}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
