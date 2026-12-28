"use client";

import { useState } from "react";
import { Check, FileSpreadsheet, MailSearch, X } from "lucide-react";
import { useAction } from "@/lib/use-action";
import { Button } from "@/components/ui";
import { resolveMail, scanNow, syncSheetNow } from "./actions";

const msg = (r: unknown) => (r as { message?: string })?.message ?? null;

export function ScanButton() {
  const [pending, run] = useAction();
  return (
    <Button pending={pending} icon={<MailSearch className="h-4 w-4" />} onClick={() => run(() => scanNow(), { success: msg, loading: "Reading the last 14 days of job emails…" })}>
      {pending ? "Reading…" : "Scan email"}
    </Button>
  );
}

export function SheetButton({ url }: { url: string | null }) {
  const [pending, run] = useAction();
  const [link, setLink] = useState(url);
  return (
    <div className="flex items-center gap-2">
      {link && (
        <a href={link} target="_blank" rel="noreferrer" className="btn-ghost">
          <FileSpreadsheet className="h-4 w-4 text-emerald-600" /> Open Google Sheet
        </a>
      )}
      <Button
        variant={link ? "quiet" : "accent"}
        pending={pending}
        icon={link ? undefined : <FileSpreadsheet className="h-4 w-4" />}
        onClick={() =>
          run(async () => {
            const r = await syncSheetNow();
            if (r.url) setLink(r.url);
            return r;
          }, { success: msg, loading: link ? "Updating the sheet…" : "Creating your Google Sheet…" })
        }
      >
        {link ? "Sync now" : "Create Google Sheet"}
      </Button>
    </div>
  );
}

export function ReviewRow({
  id,
  options,
  guess,
}: {
  id: string;
  options: { id: string; label: string }[];
  guess: string | null;
}) {
  const [pending, run] = useAction();
  const [choice, setChoice] = useState(guess ?? "");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select value={choice} onChange={(e) => setChoice(e.target.value)} className="input w-auto max-w-64 py-1.5 text-xs">
        <option value="">Choose the application…</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
      <Button size="sm" variant="primary" disabled={!choice} pending={pending} icon={<Check className="h-3.5 w-3.5" />} onClick={() => run(() => resolveMail(id, choice), { success: msg })}>
        Apply
      </Button>
      <Button size="sm" variant="quiet" pending={pending} icon={<X className="h-3.5 w-3.5" />} onClick={() => run(() => resolveMail(id, null), { success: msg })}>
        Ignore
      </Button>
    </div>
  );
}
