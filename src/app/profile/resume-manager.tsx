"use client";

import { useRef, useState } from "react";
import { FileText, Star, Trash2, Upload } from "lucide-react";
import { deleteResume, setDefaultResume, uploadResume } from "@/app/actions";
import type { Resume } from "@/db/schema";
import { useAction } from "@/lib/use-action";
import { Button } from "@/components/ui";
import { ROLE_OPTIONS } from "./options";

function ResumeRow({ r }: Readonly<{ r: Resume }>) {
  const [busy, run] = useAction();
  const [sure, setSure] = useState(false);
  return (
    <li className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-red-500/10 text-red-500 ring-1 ring-red-500/20">
        <FileText className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <a href={`/api/resumes/${r.id}`} target="_blank" rel="noreferrer" className="font-medium text-fg hover:underline">
          {r.label}
        </a>
        <p className="truncate text-xs text-muted">{r.fileName}</p>
      </div>
      {r.isDefault && <span className="chip-green">Default</span>}
      {r.targetRoles.map((role) => (
        <span key={role} className="chip-neutral">
          {role}
        </span>
      ))}
      <div className="ml-auto flex gap-1.5">
        {!r.isDefault && (
          <Button size="sm" pending={busy && !sure} icon={<Star className="h-3.5 w-3.5" />} onClick={() => run(() => setDefaultResume(r.id), { success: `${r.label} is now the default` })}>
            Make default
          </Button>
        )}
        {sure ? (
          <span className="animate-pop flex gap-1">
            <Button size="sm" variant="quiet" onClick={() => setSure(false)}>
              Keep
            </Button>
            <Button size="sm" variant="danger" pending={busy} onClick={() => run(() => deleteResume(r.id), { success: `Deleted ${r.label}` })}>
              Delete
            </Button>
          </span>
        ) : (
          <Button size="sm" variant="quiet" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setSure(true)} aria-label={`Delete ${r.label}`} />
        )}
      </div>
    </li>
  );
}

export function ResumeManager({ resumes, storageReady }: Readonly<{ resumes: Resume[]; storageReady: boolean }>) {
  const [pending, run] = useAction();
  const [fileName, setFileName] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <section className="card space-y-4 p-5 sm:p-6">
      <div>
        <h2 className="section-title text-[15px]">Resumes</h2>
        <p className="mt-1 text-sm text-muted">
          Upload a variant per role. Easy Apply attaches the one whose roles match the lead, falling back to the default.
        </p>
      </div>

      {!storageReady && (
        <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
          Set <code>SUPABASE_URL</code> and <code>SUPABASE_SERVICE_ROLE_KEY</code> to enable uploads.
        </p>
      )}

      {resumes.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {resumes.map((r) => (
            <ResumeRow key={r.id} r={r} />
          ))}
        </ul>
      )}

      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          run(() => uploadResume(null, fd), { success: "Resume uploaded", loading: "Uploading resume…" }).then((r) => {
            if (!(r && typeof r === "object" && r.error)) {
              formRef.current?.reset();
              setFileName(null);
            }
          });
        }}
        className="space-y-3 rounded-xl border border-dashed border-line-strong bg-surface-2/40 p-4"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="group flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2 text-sm transition-colors hover:border-accent/50">
            <Upload className="h-4 w-4 text-muted transition-colors group-hover:text-accent" />
            <span className={`truncate ${fileName ? "text-fg" : "text-muted"}`}>{fileName ?? "Choose a PDF (max 5 MB)"}</span>
            <input
              name="file"
              type="file"
              accept="application/pdf"
              required
              disabled={!storageReady}
              className="sr-only"
              onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
            />
          </label>
          <input name="label" className="input" placeholder="Label, e.g. Backend v3" disabled={!storageReady} />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">For roles:</span>
          {ROLE_OPTIONS.map((r) => (
            <label
              key={r}
              className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-fg-2 transition-all select-none active:scale-95 has-[:checked]:border-accent/50 has-[:checked]:bg-accent-soft has-[:checked]:text-accent"
            >
              <input type="checkbox" name="targetRoles" value={r} disabled={!storageReady} className="sr-only" /> {r}
            </label>
          ))}
          <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-fg-2 transition-all select-none active:scale-95 has-[:checked]:border-accent/50 has-[:checked]:bg-accent-soft has-[:checked]:text-accent">
            <input type="checkbox" name="isDefault" disabled={!storageReady} className="sr-only" /> <Star className="h-3 w-3" /> Default
          </label>
          <Button type="submit" variant="primary" className="ml-auto" pending={pending} disabled={!storageReady} icon={<Upload className="h-4 w-4" />}>
            Upload
          </Button>
        </div>
      </form>
    </section>
  );
}
