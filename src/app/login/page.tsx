"use client";

import { Suspense, useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { login } from "@/app/actions";
import { Logo } from "@/components/shell";
import { Spinner } from "@/components/ui";

function LoginForm() {
  const next = useSearchParams().get("next") ?? "/";
  const [state, action, pending] = useActionState(login, {});
  return (
    <form action={action} className="card animate-pop w-full max-w-sm space-y-5 p-7 shadow-pop">
      <div className="space-y-3">
        <Logo />
        <p className="text-sm text-muted">Your job-hunt command center. Enter your password to continue.</p>
      </div>
      <input type="hidden" name="next" value={next} />
      <input name="password" type="password" autoFocus required className="input" placeholder="Password" />
      {state.error && <p className="animate-pop text-sm text-red-600 dark:text-red-400">{state.error}</p>}
      <button className="btn-accent w-full" disabled={pending}>
        {pending ? <Spinner /> : null}
        {pending ? "Checking…" : "Sign in"}
        {!pending && <ArrowRight className="h-4 w-4" />}
      </button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="relative flex min-h-dvh items-center justify-center px-4">
      <div className="app-backdrop pointer-events-none fixed inset-0" />
      <div className="pointer-events-none fixed top-1/3 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-emerald-500/20 blur-3xl" />
      <Suspense>
        <LoginForm />
      </Suspense>
    </div>
  );
}
