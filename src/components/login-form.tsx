"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { ArrowRight, Eye, EyeOff, Lock, Mail } from "lucide-react";
import type { FormState } from "@/lib/validators";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="group mt-3 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-ink text-sm font-semibold text-white shadow-[0_10px_30px_-12px_rgba(0,0,0,0.55)] transition-all hover:bg-ink-2 hover:shadow-[0_14px_34px_-12px_rgba(154,119,65,0.55)] disabled:opacity-60"
    >
      {pending ? "Signing in…" : "Sign in"}
      {!pending && <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />}
    </button>
  );
}

const field =
  "field h-12 w-full rounded-xl border border-line-2 bg-surface pl-11 pr-3 text-sm text-fg placeholder:text-muted/70";

export function LoginForm({
  action,
  next,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  next: string;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(action, { ok: false });
  const [show, setShow] = useState(false);
  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      {state.message && (
        <div className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">{state.message}</div>
      )}
      <div>
        <label htmlFor="email" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">Email</label>
        <div className="relative">
          <Mail size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <input id="email" name="email" type="email" autoComplete="username" autoFocus key={state.values?.email ?? ""} defaultValue={state.values?.email ?? ""} className={field} placeholder="you@mindsetmedia.ae" />
        </div>
      </div>
      <div>
        <label htmlFor="password" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">Password</label>
        <div className="relative">
          <Lock size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <input
            id="password"
            name="password"
            type={show ? "text" : "password"}
            autoComplete="current-password"
            className={field + " pr-11"}
            placeholder="••••••••"
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            aria-label={show ? "Hide password" : "Show password"}
            className="absolute right-3 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-muted hover:text-heading"
          >
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>
      <SubmitButton />
    </form>
  );
}
