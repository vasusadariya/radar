"use client";

import { useCallback, useTransition } from "react";
import { toast } from "sonner";
import { startBusy } from "@/components/progress";

type Result = { error?: string | null } | void | undefined | null;

type Messages = {
  /** Shown as a toast once the action succeeds. */
  success?: string | ((r: Result) => string | null);
  /** Shown while it runs (only for slow actions — most finish before it would matter). */
  loading?: string;
};

function notifyResult(r: Result, msg: Messages, id: ReturnType<typeof toast.loading> | undefined) {
  if (r && typeof r === "object" && r.error) {
    toast.error(r.error, { id });
  } else {
    const text = typeof msg.success === "function" ? msg.success(r) : msg.success;
    if (text) toast.success(text, { id });
    else if (id !== undefined) toast.dismiss(id);
  }
}

/**
 * Wraps a server action so every click gets: an instant pending state for the
 * button, the global top progress bar, and a toast on success or failure.
 */
export function useAction() {
  const [pending, start] = useTransition();
  const run = useCallback(
    (fn: () => Promise<Result>, msg: Messages = {}) =>
      new Promise<Result>((resolve) => {
        start(async () => {
          const done = startBusy();
          const id = msg.loading ? toast.loading(msg.loading) : undefined;
          try {
            const r = await fn();
            notifyResult(r, msg, id);
            resolve(r);
          } catch (err) {
            // redirect() inside a server action throws on purpose; let Next handle it.
            if (err && typeof err === "object" && "digest" in err && String((err as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")) {
              if (typeof msg.success === "string") toast.success(msg.success, { id });
              else if (id !== undefined) toast.dismiss(id);
              throw err;
            }
            toast.error(err instanceof Error ? err.message : "Something went wrong", { id });
            resolve({ error: "failed" });
          } finally {
            done();
          }
        });
      }),
    [],
  );
  return [pending, run] as const;
}
