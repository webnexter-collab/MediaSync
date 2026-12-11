import { login } from "@/actions/auth";
import { LoginForm } from "@/components/login-form";
import { ThemeToggle } from "@/components/theme-toggle";
import { safeNextPath } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; expired?: string }> }) {
  const { next, expired } = await searchParams;
  const year = new Date().getFullYear();
  return (
    <div className="grid min-h-screen bg-bg lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-[#0b0b0c] text-white lg:flex lg:flex-col">
        <div className="ms-aurora ms-aurora-a" />
        <div className="ms-aurora ms-aurora-b" />
        <div className="ms-aurora ms-aurora-c" />
        <div className="ms-grid" />
        <div className="ms-grain" />

        <div className="relative z-10 flex items-center gap-3 px-12 pt-10 text-[11px] font-semibold uppercase tracking-[0.28em] text-[#d6b77d]">
          <span className="h-px w-8 bg-[#d6b77d]/60" />
          MediaSync
        </div>

        <div className="relative z-10 flex flex-1 flex-col justify-center px-12">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/mindset-logo-white.png" alt="Mindset Media" className="ms-rise w-[min(440px,80%)] select-none" draggable={false} />
          <p className="ms-rise ms-rise-2 mt-10 max-w-md font-display text-[28px] font-medium leading-snug text-white/90">
            Every booking, every medium, every dirham — in one place.
          </p>
          <div className="ms-rise ms-rise-3 mt-8 flex flex-wrap gap-2">
            {["Booking Orders", "Tracker", "Proforma & Invoices", "Revenue Reports"].map((t) => (
              <span key={t} className="rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1.5 text-xs text-white/75 backdrop-blur-sm">
                {t}
              </span>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between px-12 pb-10 text-xs text-white/40">
          <span>© {year} Mindset Media · Dubai</span>
          <span>IMI · Iraq Media · Beirut Media</span>
        </div>
      </aside>

      {/* Sign-in panel */}
      <main className="relative flex min-h-screen flex-col">
        <div className="flex items-center justify-between px-6 pt-6 sm:px-10">
          {/* Logo on small screens, where the brand panel is hidden */}
          <div className="rounded-lg bg-[#0b0b0c] px-3 py-2 lg:invisible">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/mindset-logo-white.png" alt="Mindset Media" className="h-6 w-auto" />
          </div>
          <ThemeToggle className="grid h-9 w-9 place-items-center rounded-full border border-line-2 bg-surface text-muted transition-colors hover:text-heading" />
        </div>

        <div className="flex flex-1 items-center justify-center px-6 py-12 sm:px-10">
          <div className="w-full max-w-[400px]">
            <div className="ms-rise">
              <div className="text-[11px] font-semibold uppercase tracking-[0.24em] text-teal-ink">Welcome back</div>
              <h1 className="mt-3 font-display text-[40px] font-semibold leading-[1.05] text-heading">Sign in to MediaSync</h1>
              <p className="mt-3 text-sm text-muted">Use your Mindset Media work email to continue.</p>
            </div>
            {expired && (
              <div className="ms-rise mt-6 rounded-xl border border-teal/30 bg-teal/10 px-4 py-3 text-sm text-heading">
                Your session has ended. Please sign in again.
              </div>
            )}
            <div className="ms-rise ms-rise-2 mt-9">
              <LoginForm action={login} next={safeNextPath(next)} />
            </div>
            <p className="ms-rise ms-rise-3 mt-8 text-center text-xs text-muted">
              Need access or forgot your password? Ask your MediaSync administrator.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
