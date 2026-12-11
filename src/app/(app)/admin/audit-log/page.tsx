import Link from "next/link";
import { and, desc, eq, gt, ilike, like, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { PageHeader, Card, EmptyState } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

const DUBAI = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dubai", day: "2-digit", month: "short", year: "numeric",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
});

const FILTERS: [string, string][] = [
  ["all", "All events"],
  ["login.", "Sign-ins"],
  ["login.failed", "Failed sign-ins"],
  ["login.locked", "Lockouts"],
  ["access.denied", "Access denied"],
  ["user.", "User changes"],
  ["password.", "Password changes"],
  ["bo.", "Booking order approvals"],
  ["finance.", "Finance changes"],
];

const TONE: Record<string, string> = {
  "login.failed": "bg-danger/12 text-danger",
  "login.locked": "bg-danger/12 text-danger",
  "access.denied": "bg-danger/12 text-danger",
  "password.change_failed": "bg-danger/12 text-danger",
  "login.success": "bg-good/12 text-good",
};

export default async function AuditLogPage({ searchParams }: { searchParams: Promise<{ type?: string; q?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const type = FILTERS.some(([k]) => k === sp.type) ? sp.type! : "all";
  const q = (sp.q ?? "").trim().slice(0, 100);

  const conds: (SQL | undefined)[] = [];
  if (type !== "all") conds.push(type.endsWith(".") ? like(auditLogs.action, `${type}%`) : eq(auditLogs.action, type));
  if (q) conds.push(ilike(auditLogs.email, `%${q}%`));

  const since = sql`now() - interval '24 hours'`;
  const [rows, [stats]] = await Promise.all([
    db.select().from(auditLogs).where(and(...conds)).orderBy(desc(auditLogs.createdAt)).limit(300),
    db
      .select({
        failed: sql<number>`count(*) filter (where ${auditLogs.action} = 'login.failed')::int`,
        locked: sql<number>`count(*) filter (where ${auditLogs.action} = 'login.locked')::int`,
        denied: sql<number>`count(*) filter (where ${auditLogs.action} = 'access.denied')::int`,
        ok: sql<number>`count(*) filter (where ${auditLogs.action} = 'login.success')::int`,
      })
      .from(auditLogs)
      .where(gt(auditLogs.createdAt, since)),
  ]);

  const tiles: [string, number, boolean][] = [
    ["Sign-ins (24h)", stats?.ok ?? 0, false],
    ["Failed sign-ins (24h)", stats?.failed ?? 0, (stats?.failed ?? 0) > 0],
    ["Lockouts (24h)", stats?.locked ?? 0, (stats?.locked ?? 0) > 0],
    ["Access denied (24h)", stats?.denied ?? 0, (stats?.denied ?? 0) > 0],
  ];

  return (
    <div>
      <PageHeader title="Security Log" subtitle="Sign-ins, failed attempts, lockouts, blocked actions and key changes. Newest first." />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {tiles.map(([label, n, alert]) => (
          <div key={label} className={`rounded-2xl border p-5 ${alert ? "border-danger/30 bg-danger/5" : "border-line bg-surface"}`}>
            <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">{label}</div>
            <div className={`mt-2 font-display text-3xl font-semibold tnum ${alert ? "text-danger" : "text-heading"}`}>{n}</div>
          </div>
        ))}
      </div>

      <form method="get" className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map(([k, label]) => (
          <Link
            key={k}
            href={`/admin/audit-log?type=${encodeURIComponent(k)}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium ${type === k ? "border-ink bg-ink text-white" : "border-line-2 bg-surface hover:bg-bg"}`}
          >
            {label}
          </Link>
        ))}
        <input type="hidden" name="type" value={type} />
        <input name="q" defaultValue={q} placeholder="Filter by email" className="field ml-auto h-9 w-56 rounded-lg border border-line-2 bg-surface px-3 text-sm" />
      </form>

      <Card>
        {rows.length === 0 ? (
          <EmptyState title="No events" hint="Nothing matches this filter yet." />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-line bg-bg/60">
              <tr className="text-left text-[11px] uppercase tracking-wider text-muted">
                <th className="px-4 py-3 font-semibold">When (Dubai)</th>
                <th className="px-4 py-3 font-semibold">Event</th>
                <th className="px-4 py-3 font-semibold">User</th>
                <th className="px-4 py-3 font-semibold">Details</th>
                <th className="px-4 py-3 font-semibold">IP</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-line last:border-0">
                  <td className="whitespace-nowrap px-4 py-2.5 tnum text-muted">{DUBAI.format(r.createdAt)}</td>
                  <td className="px-4 py-2.5">
                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${TONE[r.action] ?? "bg-heading/[0.07] text-heading"}`}>{r.action}</span>
                  </td>
                  <td className="px-4 py-2.5">{r.email ?? "—"}</td>
                  <td className="px-4 py-2.5 text-muted">
                    {[r.entity && `${r.entity}${r.entityId ? ` #${r.entityId}` : ""}`, r.detail].filter(Boolean).join(" · ") || "—"}
                  </td>
                  <td className="px-4 py-2.5 tnum text-muted">{r.ip ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <p className="mt-3 text-xs text-muted">Shows the latest 300 matching events. Sign-ins lock for 15 minutes after 5 failed attempts on one email, or 20 from one address.</p>
    </div>
  );
}
