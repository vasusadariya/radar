"use client";

import { useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { deleteLead, saveLeadNotes, saveTracking } from "@/app/actions";
import { useAction } from "@/lib/use-action";
import { Button } from "./ui";

export function NotesForm({ leadId, notes }: { leadId: string; notes: string }) {
  const [pending, run] = useAction();
  const [dirty, setDirty] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        run(() => saveLeadNotes(leadId, fd), { success: "Notes saved" }).then(() => setDirty(false));
      }}
      className="space-y-2"
    >
      <textarea
        name="notes"
        defaultValue={notes}
        onChange={() => setDirty(true)}
        rows={4}
        className="input"
        placeholder="Anything worth remembering…"
      />
      <div className="flex items-center gap-2">
        <Button type="submit" pending={pending} disabled={!dirty} icon={<Check className="h-4 w-4" />}>
          Save notes
        </Button>
        {dirty && <span className="animate-pop text-xs text-muted">Unsaved changes</span>}
      </div>
    </form>
  );
}

export function DeleteLeadButton({ leadId, company }: { leadId: string; company: string }) {
  const [sure, setSure] = useState(false);
  const [pending, run] = useAction();
  if (!sure)
    return (
      <Button variant="danger" className="w-full" icon={<Trash2 className="h-4 w-4" />} onClick={() => setSure(true)}>
        Delete lead
      </Button>
    );
  return (
    <div className="animate-pop space-y-2 rounded-xl border border-red-500/25 bg-red-500/5 p-3">
      <p className="text-sm text-fg-2">Delete {company} and its drafts? This can&apos;t be undone.</p>
      <div className="flex gap-2">
        <Button size="sm" variant="quiet" onClick={() => setSure(false)}>
          Keep
        </Button>
        <Button size="sm" variant="danger" pending={pending} onClick={() => run(() => deleteLead(leadId), { success: `Deleted ${company}` })}>
          Yes, delete
        </Button>
      </div>
    </div>
  );
}

/** Job ID + next step (e.g. "HackerRank test" on a date) — drives reminders and the Google Sheet. */
export function TrackingForm({
  leadId,
  jobRef,
  nextStep,
  nextStepAt,
  appliedAt,
}: {
  leadId: string;
  jobRef: string;
  nextStep: string;
  nextStepAt: string;
  appliedAt: string | null;
}) {
  const [pending, run] = useAction();
  const [dirty, setDirty] = useState(false);
  return (
    <form
      onChange={() => setDirty(true)}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        run(() => saveTracking(leadId, fd), { success: "Saved" }).then(() => setDirty(false));
      }}
      className="space-y-2.5 border-t border-line pt-4"
    >
      {appliedAt && <p className="text-xs text-muted">Applied on {appliedAt}</p>}
      <label className="block">
        <span className="mb-1 block text-xs text-muted">Job ID</span>
        <input name="jobRef" defaultValue={jobRef} className="input py-1.5 font-mono text-xs" placeholder="e.g. REF092028W" />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs text-muted">Next step</span>
        <input name="nextStep" defaultValue={nextStep} className="input py-1.5 text-sm" placeholder="e.g. HackerRank test, Round 1" />
      </label>
      <label className="block">
        <span className="mb-1 block text-xs text-muted">When (IST) — you get a reminder the day before</span>
        <input name="nextStepAt" type="datetime-local" defaultValue={nextStepAt} className="input py-1.5 text-sm" />
      </label>
      {dirty && (
        <Button type="submit" size="sm" variant="primary" pending={pending} icon={<Check className="h-3.5 w-3.5" />}>
          Save
        </Button>
      )}
    </form>
  );
}
