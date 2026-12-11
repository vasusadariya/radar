"use client";

import { Plus } from "lucide-react";
import { createLead } from "@/app/actions";
import { useAction } from "@/lib/use-action";
import { Button } from "@/components/ui";
import { PageHeader } from "@/components/page-header";

export default function NewLeadPage() {
  const [pending, run] = useAction();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Add a lead" subtitle="For anything you found yourself — a hiring post, a referral, a company you want to target." />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          run(() => createLead(null, fd), { success: `Added ${fd.get("company")}` });
        }}
        className="card space-y-5 p-5 sm:p-6"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="company">Company *</label>
            <input id="company" name="company" required autoFocus className="input" />
          </div>
          <div>
            <label className="label" htmlFor="website">Website</label>
            <input id="website" name="website" className="input" placeholder="acme.ai" />
          </div>
          <div>
            <label className="label" htmlFor="source">Type</label>
            <select id="source" name="source" className="input" defaultValue="POST">
              <option value="POST">Hiring post (LinkedIn / X)</option>
              <option value="MANUAL">Other</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="roleGuess">Role</label>
            <input id="roleGuess" name="roleGuess" className="input" placeholder="Backend Engineer Intern" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="postUrl">Post or job URL</label>
            <input id="postUrl" name="postUrl" type="url" className="input" placeholder="https://www.linkedin.com/posts/…" />
          </div>
          <div>
            <label className="label" htmlFor="postAuthor">Posted by</label>
            <input id="postAuthor" name="postAuthor" className="input" placeholder="Name, title" />
          </div>
          <div>
            <label className="label" htmlFor="title">Headline (optional)</label>
            <input id="title" name="title" className="input" placeholder="Defaults to role at company" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="description">What they do</label>
            <input id="description" name="description" className="input" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="notes">Notes</label>
            <textarea id="notes" name="notes" rows={3} className="input" />
          </div>
        </div>
        <div className="flex justify-end border-t border-line pt-4">
          <Button type="submit" variant="accent" pending={pending} icon={<Plus className="h-4 w-4" />}>
            {pending ? "Adding…" : "Add lead"}
          </Button>
        </div>
      </form>
    </div>
  );
}
