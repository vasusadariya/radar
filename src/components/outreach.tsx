"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { AtSign, Check, Paperclip, PenLine, Plus, Send, Trash2, UserPlus, X } from "lucide-react";
import {
  addContact,
  discardDraft,
  draftForContact,
  saveDraft,
  sendMessage,
  updateContactEmail,
} from "@/app/outreach-actions";
import { useAction } from "@/lib/use-action";
import { Button } from "./ui";

type Contact = {
  id: string;
  name: string;
  title: string | null;
  email: string | null;
  emailSource: string | null;
  emailVerified: boolean;
  foundVia: string | null;
  hasDraft: boolean;
};

const SOURCE_BADGE: Record<string, { label: string; cls: string }> = {
  HUNTER: { label: "Hunter", cls: "chip-green" },
  APOLLO: { label: "Apollo", cls: "chip-green" },
  MANUAL: { label: "Added by you", cls: "chip-neutral" },
  PATTERN: { label: "Guessed", cls: "chip-amber" },
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

function ContactRow({ c, leadId }: Readonly<{ c: Contact; leadId: string }>) {
  const [saving, runSave] = useAction();
  const [drafting, runDraft] = useAction();
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState(c.email ?? "");
  const badge = c.emailSource ? SOURCE_BADGE[c.emailSource] : null;

  return (
    <li className="flex gap-3 py-3.5">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-emerald-400/25 to-sky-400/25 text-xs font-semibold text-fg ring-1 ring-line">
        {initials(c.name)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-fg">{c.name}</span>
          {c.title && <span className="text-sm text-muted">{c.title}</span>}
          {badge && (
            <span className={badge.cls}>
              {badge.label}
              {c.emailVerified ? " · verified" : ""}
            </span>
          )}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm">
          {editing ? (
            <form
              className="flex w-full flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                runSave(() => updateContactEmail(c.id, leadId, email), { success: "Email updated" }).then((r) => {
                  if (!(r && typeof r === "object" && r.error)) setEditing(false);
                });
              }}
            >
              <input autoFocus value={email} onChange={(e) => setEmail(e.target.value)} className="input max-w-xs py-1.5 font-mono text-xs" placeholder="name@company.com" />
              <Button type="submit" size="sm" variant="primary" pending={saving} icon={<Check className="h-3.5 w-3.5" />}>
                Save
              </Button>
              <Button size="sm" variant="quiet" onClick={() => setEditing(false)} icon={<X className="h-3.5 w-3.5" />}>
                Cancel
              </Button>
            </form>
          ) : (
            <>
              <span className={`flex items-center gap-1 ${c.email ? "font-mono text-xs text-fg-2" : "text-muted"}`}>
                {c.email && <AtSign className="h-3.5 w-3.5 text-muted" />}
                {c.email ?? "No email found"}
              </span>
              <button className="text-xs text-muted underline-offset-2 hover:text-fg hover:underline" onClick={() => setEditing(true)}>
                {c.email ? "Edit" : "Add email"}
              </button>
            </>
          )}
          {c.email && !c.hasDraft && !editing && (
            <Button
              size="sm"
              className="ml-auto"
              pending={drafting}
              icon={<PenLine className="h-3.5 w-3.5" />}
              onClick={() => runDraft(() => draftForContact(leadId, c.id), { success: `Draft ready for ${c.name}`, loading: `Writing an email to ${c.name}…` })}
            >
              {drafting ? "Drafting…" : "Draft email"}
            </Button>
          )}
        </div>
        {c.foundVia && <p className="mt-1 text-xs text-muted">{c.foundVia}</p>}
      </div>
    </li>
  );
}

export function ContactsPanel({ leadId, contacts }: Readonly<{ leadId: string; contacts: Contact[] }>) {
  const [adding, run] = useAction();
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <section className="card p-5">
      <div className="flex items-center justify-between">
        <h2 className="section-title flex items-center gap-2">
          People <span className="chip-neutral">{contacts.length}</span>
        </h2>
        <Button size="sm" variant={open ? "quiet" : "ghost"} onClick={() => setOpen((o) => !o)} icon={open ? <X className="h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}>
          {open ? "Cancel" : "Add person"}
        </Button>
      </div>
      {contacts.length === 0 && !open && <p className="mt-2 text-sm text-muted">No one yet. Run Easy Apply, or add someone you found yourself.</p>}
      {contacts.length > 0 && (
        <ul className="divide-y divide-line">
          {contacts.map((c) => (
            <ContactRow key={c.id} c={c} leadId={leadId} />
          ))}
        </ul>
      )}
      {open && (
        <form
          ref={formRef}
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            run(() => addContact(leadId, null, fd), { success: `Added ${fd.get("name")}` }).then((r) => {
              if (!(r && typeof r === "object" && r.error)) {
                formRef.current?.reset();
                setOpen(false);
              }
            });
          }}
          className="animate-pop mt-3 grid gap-2 rounded-xl border border-line bg-surface-2/60 p-3 sm:grid-cols-3"
        >
          <input name="name" required placeholder="Name" className="input" autoFocus />
          <input name="title" placeholder="Title (e.g. CTO)" className="input" />
          <input name="email" type="email" required placeholder="Email" className="input" />
          <div className="sm:col-span-3">
            <Button type="submit" variant="primary" pending={adding} icon={<Plus className="h-4 w-4" />}>
              Add person
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

type Draft = {
  id: string;
  to: string;
  toName: string;
  subject: string;
  body: string;
  resumeId: string | null;
  inGmail: boolean;
  guessed: boolean;
  followUp?: boolean;
};

export function DraftCard({
  d,
  resumes,
  gmailConnected,
}: Readonly<{
  d: Draft;
  resumes: { id: string; label: string }[];
  gmailConnected: boolean;
}>) {
  const [saving, runSave] = useAction();
  const [sending, runSend] = useAction();
  const [discarding, runDiscard] = useAction();
  const [confirming, setConfirming] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const fd = () => new FormData(formRef.current!);

  return (
    <form
      ref={formRef}
      onChange={() => setDirty(true)}
      onSubmit={(e) => {
        e.preventDefault();
        runSave(() => saveDraft(d.id, null, fd()), { success: d.inGmail ? "Saved — Gmail draft updated" : "Draft saved" }).then((r) => {
          if (!(r && typeof r === "object" && r.error)) setDirty(false);
        });
      }}
      className={`card space-y-3 p-5 ${leaving ? "leaving" : ""}`}
    >
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium text-fg">
          {d.followUp ? "Follow-up to" : "To"} {d.toName}
        </span>
        {d.inGmail && <span className="chip-sky">In Gmail drafts</span>}
        {d.guessed && <span className="chip-amber">Email is a guess — check it</span>}
        {dirty && <span className="chip-neutral animate-pop">Unsaved changes</span>}
      </div>
      <input name="to" defaultValue={d.to} className="input font-mono text-xs" aria-label="To" />
      <input name="subject" defaultValue={d.subject} className="input font-medium" aria-label="Subject" />
      <textarea name="body" defaultValue={d.body} rows={8} className="input text-sm leading-relaxed" aria-label="Body" />
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex items-center">
          <Paperclip className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted" />
          <select name="resumeId" defaultValue={d.resumeId ?? ""} className="input w-auto py-1.5 pl-8 text-sm" aria-label="Resume">
            <option value="">No attachment</option>
            {resumes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" pending={saving} icon={<Check className="h-4 w-4" />}>
          Save
        </Button>
        <Button
          variant="quiet"
          pending={discarding}
          icon={<Trash2 className="h-4 w-4" />}
          onClick={() =>
            runDiscard(async () => {
              const r = await discardDraft(d.id);
              if (!r.error) setLeaving(true);
              return r;
            }, { success: "Draft discarded" })
          }
        >
          Discard
        </Button>
        <div className="ml-auto flex items-center gap-2">
          {confirming ? (
            <span className="animate-pop flex items-center gap-2 rounded-xl bg-surface-2 py-1 pr-1 pl-3">
              <span className="text-sm text-fg-2">Send to {d.to || "this address"}?</span>
              <Button size="sm" variant="quiet" onClick={() => setConfirming(false)}>
                No
              </Button>
              <Button
                size="sm"
                variant="accent"
                pending={sending}
                icon={<Send className="h-3.5 w-3.5" />}
                onClick={() =>
                  runSend(
                    async () => {
                      // Save what's on screen first, so the edited version is what goes out.
                      const saved = await saveDraft(d.id, null, fd());
                      if (saved.error) return saved;
                      const r = await sendMessage(d.id);
                      if (!r.error) setLeaving(true);
                      return r;
                    },
                    { success: `Sent to ${d.toName} 🎉`, loading: "Sending…" },
                  ).then(() => setConfirming(false))
                }
              >
                Yes, send
              </Button>
            </span>
          ) : (
            <Button
              variant="accent"
              disabled={!gmailConnected}
              title={gmailConnected ? "Sends exactly what's shown above" : "Connect Gmail on the Profile page"}
              icon={<Send className="h-4 w-4" />}
              onClick={() => {
                if (!gmailConnected) return toast.error("Connect Gmail on the Profile page first");
                setConfirming(true);
              }}
            >
              Send
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
