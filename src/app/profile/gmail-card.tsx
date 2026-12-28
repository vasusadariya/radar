import { DisconnectGmail } from "./disconnect-gmail";

const MESSAGES: Record<string, { text: string; ok: boolean }> = {
  connected: { text: "Gmail connected.", ok: true },
  denied: { text: "You declined access on Google's screen.", ok: false },
  bad_state: { text: "That sign-in link expired. Try again.", ok: false },
  error: { text: "Google returned an error.", ok: false },
};

export function GmailCard({
  account,
  configured,
  status,
  detail,
  needsSheets = false,
}: {
  needsSheets?: boolean;
  account: { email: string | null } | null;
  configured: boolean;
  status?: string;
  detail?: string;
}) {
  const msg = status ? MESSAGES[status] : null;
  return (
    <section className="card space-y-4 p-5 sm:p-6">
      <div>
        <h2 className="section-title text-[15px]">Gmail</h2>
        <p className="mt-1 text-sm text-muted">
          Easy Apply puts each email in your Gmail drafts with the resume attached. Sending only happens when you click
          Send, capped at 15 a day to protect your inbox reputation.
        </p>
      </div>
      {msg && (
        <p className={`animate-pop rounded-xl px-3 py-2 text-sm ${msg.ok ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-red-500/10 text-red-700 dark:text-red-300"}`}>
          {msg.text}
          {detail ? ` ${detail}` : ""}
        </p>
      )}
      {!configured ? (
        <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
          Set <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> to enable this (see README).
        </p>
      ) : account ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface-2/50 p-3">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
          </span>
          <span className="text-sm font-medium text-fg">{account.email ?? "your Google account"}</span>
          <span className="chip-green">Connected</span>
          <DisconnectGmail />
          {needsSheets && (
            <p className="w-full text-xs text-amber-700 dark:text-amber-300">
              New: Radar can keep a live Google Sheet of your applications.{" "}
              <a href="/api/google/connect" className="font-medium underline underline-offset-2">
                Reconnect Google
              </a>{" "}
              once to allow it (Radar can only touch the sheet it creates).
            </p>
          )}
        </div>
      ) : (
        <a href="/api/google/connect" className="btn-accent">
          Connect Gmail
        </a>
      )}
    </section>
  );
}
