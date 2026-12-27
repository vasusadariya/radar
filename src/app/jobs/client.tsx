"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, Bookmark, BookmarkCheck, Check, EyeOff, Plus, RefreshCw, Send, Trash2 } from "lucide-react";
import { useAction } from "@/lib/use-action";
import { Button } from "@/components/ui";
import {
  addEmployer,
  checkNow,
  connectTelegram,
  disconnectTelegram,
  dismissJob,
  removeEmployer,
  removePushSubscription,
  saveAlertSettings,
  saveJob,
  savePushSubscription,
  testAlert,
  toggleEmployer,
} from "./actions";

const msg = (r: unknown) => (r as { message?: string })?.message ?? null;

export function CheckNowButton() {
  const [pending, run] = useAction();
  return (
    <Button variant="primary" pending={pending} icon={<RefreshCw className="h-4 w-4" />} onClick={() => run(() => checkNow(), { success: msg, loading: "Checking every company…" })}>
      {pending ? "Checking…" : "Check now"}
    </Button>
  );
}

export function JobActions({ jobId, saved, dismissed }: { jobId: string; saved: boolean; dismissed: boolean }) {
  const [saving, runSave] = useAction();
  const [hiding, runHide] = useAction();
  return (
    <div className="flex items-center gap-1.5">
      <Button size="sm" variant={saved ? "quiet" : "ghost"} pending={saving} disabled={saved} icon={saved ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />} onClick={() => runSave(() => saveJob(jobId), { success: msg })}>
        {saved ? "In pipeline" : "Save"}
      </Button>
      <Button size="sm" variant="quiet" pending={hiding} icon={<EyeOff className="h-3.5 w-3.5" />} onClick={() => runHide(() => dismissJob(jobId, !dismissed), { success: dismissed ? "Restored" : "Hidden" })}>
        {dismissed ? "Unhide" : "Hide"}
      </Button>
    </div>
  );
}

export function AddEmployerForm() {
  const [pending, run] = useAction();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addEmployer(name, url), { success: msg, loading: `Finding ${name || "the company"}'s job system…` }).then((r) => {
          if (!(r && typeof r === "object" && r.error)) {
            setName("");
            setUrl("");
          }
        });
      }}
      className="grid gap-2 rounded-xl border border-dashed border-line-strong bg-surface-2/40 p-3 sm:grid-cols-[180px_1fr_auto]"
    >
      <input className="input" placeholder="Company (e.g. Wells Fargo)" value={name} onChange={(e) => setName(e.target.value)} required />
      <input className="input" placeholder="Careers page or any job's Apply link" value={url} onChange={(e) => setUrl(e.target.value)} required />
      <Button type="submit" variant="accent" pending={pending} icon={<Plus className="h-4 w-4" />}>
        Watch
      </Button>
    </form>
  );
}

export function EmployerControls({ id, enabled, name }: { id: string; enabled: boolean; name: string }) {
  const [busy, run] = useAction();
  const [sure, setSure] = useState(false);
  return (
    <div className="flex items-center gap-1">
      <label className="relative inline-flex cursor-pointer items-center" title={enabled ? "Watching" : "Paused"}>
        <input type="checkbox" className="peer sr-only" checked={enabled} disabled={busy} onChange={(e) => run(() => toggleEmployer(id, e.target.checked), { success: e.target.checked ? `Watching ${name}` : `Paused ${name}` })} />
        <span className="h-5 w-9 rounded-full bg-surface-3 transition-colors peer-checked:bg-accent" />
        <span className="absolute left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform peer-checked:translate-x-4" />
      </label>
      {sure ? (
        <Button size="sm" variant="danger" pending={busy} onClick={() => run(() => removeEmployer(id), { success: `Removed ${name}` })}>
          Remove
        </Button>
      ) : (
        <Button size="sm" variant="quiet" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={() => setSure(true)} aria-label={`Remove ${name}`} />
      )}
    </div>
  );
}

function urlB64ToUint8Array(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/** Turns on phone/laptop notifications for this browser. */
export function PushToggle({ vapidKey }: { vapidKey: string | null }) {
  const [pending, run] = useAction();
  const [state, setState] = useState<"loading" | "unsupported" | "off" | "on" | "blocked" | "ios">("loading");
  const [endpoint, setEndpoint] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const ios = /iphone|ipad/i.test(navigator.userAgent) && !(window.matchMedia("(display-mode: standalone)").matches);
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return setState(ios ? "ios" : "unsupported");
      if (Notification.permission === "denied") return setState("blocked");
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.getSubscription();
      setEndpoint(sub?.endpoint ?? null);
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  if (!vapidKey) return <p className="text-sm text-muted">Phone/laptop notifications need the VAPID keys in Vercel (see setup steps).</p>;
  if (state === "ios") return <p className="text-sm text-muted">On iPhone: tap Share → Add to Home Screen, open Radar from there, then enable notifications here.</p>;
  if (state === "unsupported") return <p className="text-sm text-muted">This browser can&apos;t show notifications.</p>;
  if (state === "blocked") return <p className="text-sm text-amber-600 dark:text-amber-400">Notifications are blocked for this site — allow them in the browser&apos;s site settings.</p>;

  const enable = () =>
    run(async () => {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return { error: "Notifications weren't allowed" };
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(vapidKey) });
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      const r = await savePushSubscription({ ...json, label: navigator.userAgent.slice(0, 80) });
      if (!r.error) {
        setEndpoint(json.endpoint);
        setState("on");
      }
      return r;
    }, { success: msg });

  const disable = () =>
    run(async () => {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      await sub?.unsubscribe();
      const r = await removePushSubscription(endpoint ?? sub?.endpoint ?? "");
      setState("off");
      return r;
    }, { success: msg });

  return state === "on" ? (
    <Button pending={pending} icon={<BellOff className="h-4 w-4" />} onClick={disable}>
      Turn off on this device
    </Button>
  ) : (
    <Button variant="accent" pending={pending || state === "loading"} icon={<Bell className="h-4 w-4" />} onClick={enable}>
      Enable on this device
    </Button>
  );
}

export function TelegramControls({ connected, name, configured }: { connected: boolean; name?: string; configured: boolean }) {
  const [pending, run] = useAction();
  if (!configured) return <p className="text-sm text-muted">Add <code className="rounded bg-surface-2 px-1">TELEGRAM_BOT_TOKEN</code> in Vercel to turn this on (see setup steps).</p>;
  return connected ? (
    <div className="flex flex-wrap items-center gap-2">
      <span className="chip-green">Connected · {name}</span>
      <Button size="sm" variant="quiet" pending={pending} onClick={() => run(() => disconnectTelegram(), { success: msg })}>
        Disconnect
      </Button>
    </div>
  ) : (
    <Button variant="accent" pending={pending} icon={<Send className="h-4 w-4" />} onClick={() => run(() => connectTelegram(), { success: msg })}>
      Connect Telegram
    </Button>
  );
}

export function TestAlertButton() {
  const [pending, run] = useAction();
  return (
    <Button pending={pending} icon={<Bell className="h-4 w-4" />} onClick={() => run(() => testAlert(), { success: msg })}>
      Send a test alert
    </Button>
  );
}

export function AlertSettingsForm({
  cities,
  allCities,
  levels,
  roles,
  allRoles,
  quietStart,
  quietEnd,
  telegram,
  push,
}: {
  cities: string[];
  allCities: string[];
  levels: string[];
  roles: string[];
  allRoles: readonly string[];
  quietStart: number;
  quietEnd: number;
  telegram: boolean;
  push: boolean;
}) {
  const [pending, run] = useAction();
  const chip =
    "flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-fg-2 transition-all select-none active:scale-95 has-[:checked]:border-accent/50 has-[:checked]:bg-accent-soft has-[:checked]:text-accent";
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const fmt = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? "AM" : "PM"}`;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveAlertSettings(new FormData(e.currentTarget)), { success: msg });
      }}
      className="space-y-5"
    >
      <fieldset>
        <legend className="label">Alert me for</legend>
        <div className="flex flex-wrap gap-1.5">
          {[
            ["FRESHER", "Full-time, 0 years"],
            ["INTERN_6M", "6-month internships"],
            ["INTERN", "Other internships"],
          ].map(([v, l]) => (
            <label key={v} className={chip}>
              <input type="checkbox" name="levels" value={v} defaultChecked={levels.includes(v)} className="sr-only" />
              {l}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="label">Cities</legend>
        <div className="flex flex-wrap gap-1.5">
          {allCities.map((c) => (
            <label key={c} className={chip}>
              <input type="checkbox" name="cities" value={c} defaultChecked={cities.includes(c)} className="sr-only" />
              {c}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="label">Roles</legend>
        <div className="flex flex-wrap gap-1.5">
          {allRoles.map((r) => (
            <label key={r} className={chip}>
              <input type="checkbox" name="roles" value={r} defaultChecked={roles.includes(r)} className="sr-only" />
              {r}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <span className="label">Quiet hours (IST)</span>
          <div className="flex items-center gap-2 text-sm text-muted">
            <select name="quietStart" defaultValue={quietStart} className="input w-auto py-1.5">
              {hours.map((h) => (
                <option key={h} value={h}>
                  {fmt(h)}
                </option>
              ))}
            </select>
            to
            <select name="quietEnd" defaultValue={quietEnd} className="input w-auto py-1.5">
              {hours.map((h) => (
                <option key={h} value={h}>
                  {fmt(h)}
                </option>
              ))}
            </select>
          </div>
          <p className="hint">Jobs found then arrive as one summary when quiet hours end.</p>
        </div>
        <label className={chip}>
          <input type="checkbox" name="telegram" defaultChecked={telegram} className="sr-only" /> Telegram
        </label>
        <label className={chip}>
          <input type="checkbox" name="push" defaultChecked={push} className="sr-only" /> Phone / laptop
        </label>
      </div>
      <Button type="submit" variant="primary" pending={pending} icon={<Check className="h-4 w-4" />}>
        Save alert settings
      </Button>
    </form>
  );
}
