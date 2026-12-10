import Link from "next/link";
import { and, eq, or, sql, desc } from "drizzle-orm";
import {
  ArrowUpRight, ArrowDownRight, Landmark, AlertTriangle,
  Plus, FileText, ShoppingCart, ClipboardList, Tags, CheckCircle2, FileCheck,
} from "lucide-react";
import { db } from "@/db";
import { customers, suppliers, documents, bankAccounts, payments, bookingOrders } from "@/db/schema";
import { PageHeader } from "@/components/ui";
import { formatFils, toAed } from "@/lib/money";
import { agedReceivables, agedPayables, BUCKET_KEYS, BUCKET_LABELS } from "@/lib/reports";
import { AgingChart, CashDonut } from "@/components/dashboard-charts";
import { getSession } from "@/lib/auth";
import { canSeeFinance, isSalesperson } from "@/lib/session";
import { salespersonIdForEmail } from "@/lib/scope";

export const dynamic = "force-dynamic";
const COMPANY_ID = 1;

type ScopeOpts = { salespersonId: number | null; includeFinance: boolean };

type Metrics = {
  receivable: number; payable: number; cash: number; overdue: number;
  openInvoices: number; openPOs: number; custCount: number; suppCount: number;
  aging: { bucket: string; Receivables: number; Payables: number }[];
  cashByAccount: { name: string; value: number }[];
  recent: { type: string; number: string; party: string; total: number; status: string; date: string; href: string }[];
  bo: { total: number; draft: number; confirmed: number; invoiced: number };
  recentBos: { number: string; party: string; total: number; currency: string; status: string; date: string; id: number }[];
  pro: { total: number; draft: number; sent: number; converted: number };
};

async function loadMetrics(opts: ScopeOpts): Promise<Metrics | null> {
  const { salespersonId, includeFinance } = opts;
  const boScope = salespersonId
    ? and(eq(bookingOrders.companyId, COMPANY_ID), eq(bookingOrders.salespersonId, salespersonId))
    : eq(bookingOrders.companyId, COMPANY_ID);
  try {
    // Finance metrics are only computed for finance roles.
    let recv = { grand: 0, totals: { current: 0, b1_30: 0, b31_60: 0, b61_90: 0, b90: 0 } } as Awaited<ReturnType<typeof agedReceivables>>;
    let pay = recv;
    let cash = 0;
    let cashByAccount: { name: string; value: number }[] = [];
    if (includeFinance) {
      [recv, pay] = await Promise.all([agedReceivables(), agedPayables()]);
      const accounts = await db.select().from(bankAccounts).where(eq(bankAccounts.companyId, COMPANY_ID));
      const flows = await db
        .select({ bankAccountId: payments.bankAccountId, direction: payments.direction, total: sql<number>`coalesce(sum(${payments.amountFils}),0)::bigint` })
        .from(payments).where(eq(payments.companyId, COMPANY_ID)).groupBy(payments.bankAccountId, payments.direction);
      const balOf = (id: number, opening: number) => {
        let b = opening;
        for (const f of flows) if (f.bankAccountId === id) b += f.direction === "receipt" ? Number(f.total) : -Number(f.total);
        return b;
      };
      const cashAccounts = accounts.filter((a) => a.type !== "credit_card");
      cashByAccount = cashAccounts.map((a) => ({ name: a.name, value: toAed(balOf(a.id, a.openingBalanceFils)) }));
      cash = cashAccounts.reduce((s, a) => s + balOf(a.id, a.openingBalanceFils), 0);
    }

    const [custCount, suppCount, openInvoices, openPOs] = await Promise.all([
      db.$count(customers, eq(customers.companyId, COMPANY_ID)),
      db.$count(suppliers, eq(suppliers.companyId, COMPANY_ID)),
      db.$count(
        documents,
        and(
          eq(documents.companyId, COMPANY_ID),
          eq(documents.type, "invoice"),
          or(eq(documents.status, "sent"), eq(documents.status, "partially_paid")),
        ),
      ),
      db.$count(
        documents,
        and(
          eq(documents.companyId, COMPANY_ID),
          eq(documents.type, "purchase_order"),
          or(eq(documents.status, "sent"), eq(documents.status, "partially_paid")),
        ),
      ),
    ]);

    const recentDocs = await db
      .select({
        type: documents.type, number: documents.number, status: documents.status,
        date: documents.issueDate, total: documents.grandTotalFils, id: documents.id,
        custName: customers.name, suppName: suppliers.name,
      })
      .from(documents)
      .leftJoin(customers, eq(documents.customerId, customers.id))
      .leftJoin(suppliers, eq(documents.supplierId, suppliers.id))
      .where(and(eq(documents.companyId, COMPANY_ID), or(eq(documents.type, "invoice"), eq(documents.type, "purchase_order"))))
      .orderBy(desc(documents.id))
      .limit(6);

    const hrefBase: Record<string, string> = { invoice: "/invoices", purchase_order: "/purchase-orders" };
    const typeLabel: Record<string, string> = { invoice: "Invoice", purchase_order: "Purchase order" };

    const [boTotal, boDraft, boConfirmed, boInvoiced] = await Promise.all([
      db.$count(bookingOrders, boScope),
      db.$count(bookingOrders, and(boScope, eq(bookingOrders.status, "draft"))),
      db.$count(bookingOrders, and(boScope, eq(bookingOrders.status, "confirmed"))),
      db.$count(bookingOrders, and(boScope, eq(bookingOrders.status, "invoiced"))),
    ]);
    const recentBos = await db
      .select({ id: bookingOrders.id, number: bookingOrders.number, party: bookingOrders.toName, total: bookingOrders.grandTotalFils, currency: bookingOrders.currency, status: bookingOrders.status, date: bookingOrders.issueDate })
      .from(bookingOrders)
      .where(boScope)
      .orderBy(desc(bookingOrders.id))
      .limit(6);

    // Proforma invoices (scoped to the salesperson's own bookings when restricted).
    const proRows = await db
      .select({ status: documents.status, spId: bookingOrders.salespersonId })
      .from(documents)
      .leftJoin(bookingOrders, and(eq(bookingOrders.companyId, COMPANY_ID), eq(bookingOrders.number, documents.reference)))
      .where(and(eq(documents.companyId, COMPANY_ID), eq(documents.type, "proforma_invoice")));
    const myPro = salespersonId ? proRows.filter((r) => r.spId === salespersonId) : proRows;
    const pro = {
      total: myPro.filter((r) => r.status !== "cancelled").length,
      draft: myPro.filter((r) => r.status === "draft").length,
      sent: myPro.filter((r) => r.status === "sent").length,
      converted: myPro.filter((r) => r.status === "converted").length,
    };

    const overdue = (["b1_30", "b31_60", "b61_90", "b90"] as const).reduce((s, b) => s + recv.totals[b], 0);
    const aging = BUCKET_KEYS.map((b) => ({ bucket: BUCKET_LABELS[b].replace(" days", ""), Receivables: toAed(recv.totals[b]), Payables: toAed(pay.totals[b]) }));

    return {
      receivable: recv.grand, payable: pay.grand, cash, overdue,
      openInvoices, openPOs,
      custCount, suppCount,
      aging, cashByAccount,
      recent: recentDocs.map((d) => ({
        type: typeLabel[d.type] ?? d.type, number: d.number,
        party: (d.type === "invoice" ? d.custName : d.suppName) ?? "—",
        total: d.total, status: d.status, date: d.date, href: `${hrefBase[d.type]}/${d.id}`,
      })),
      bo: { total: boTotal, draft: boDraft, confirmed: boConfirmed, invoiced: boInvoiced },
      pro,
      recentBos: recentBos.map((b) => ({ number: b.number, party: b.party ?? "—", total: b.total, currency: b.currency, status: b.status, date: b.date, id: b.id })),
    };
  } catch {
    return null;
  }
}

export default async function Dashboard() {
  const session = await getSession();
  const includeFinance = canSeeFinance(session?.role);
  const salesperson = isSalesperson(session?.role);
  const salespersonId = salesperson ? await salespersonIdForEmail(session?.email) : null;
  const m = await loadMetrics({ salespersonId, includeFinance });

  if (!m) {
    return (
      <div>
        <PageHeader title="Dashboard" subtitle="Your sales and purchasing at a glance." />
        <div className="rounded-xl border border-line bg-surface px-6 py-12 text-center">
          <p className="text-sm text-muted">Database not connected yet. Set DATABASE_URL, run the migrations, then refresh.</p>
        </div>
      </div>
    );
  }

  const stats = [
    { label: "Receivables", value: formatFils(m.receivable), sub: `${m.openInvoices} open invoices`, icon: ArrowUpRight, accent: "from-teal to-[#6f5326]", href: "/reports/aged-receivables" },
    { label: "Payables", value: formatFils(m.payable), sub: `${m.openPOs} open orders`, icon: ArrowDownRight, accent: "from-[#d9bd8a] to-[#a8844b]", href: "/reports/aged-payables" },
    { label: "Cash position", value: formatFils(m.cash), sub: `${m.cashByAccount.length} accounts`, icon: Landmark, accent: "from-ink to-ink-2", href: "/bank-accounts" },
    { label: "Overdue", value: formatFils(m.overdue), sub: "past due date", icon: AlertTriangle, accent: "from-danger to-[#8f1e18]", href: "/reports/aged-receivables" },
  ];

  const boStats = [
    { label: "Booking Orders", value: String(m.bo.total), sub: "all time", icon: ClipboardList, accent: "from-ink to-ink-2", href: "/booking-orders" },
    { label: "Draft", value: String(m.bo.draft), sub: "not yet sent", icon: FileText, accent: "from-[#8a847a] to-[#5f5a52]", href: "/booking-orders" },
    { label: "Awaiting invoice", value: String(m.bo.confirmed), sub: "confirmed", icon: CheckCircle2, accent: "from-teal to-[#6f5326]", href: "/booking-orders" },
    { label: "Invoiced", value: String(m.bo.invoiced), sub: "billed", icon: FileCheck, accent: "from-[#d9bd8a] to-[#a8844b]", href: "/booking-orders" },
  ];

  const proStats = [
    { label: "Proforma Invoices", value: String(m.pro.total), sub: "active", icon: FileText, accent: "from-ink to-ink-2" },
    { label: "Draft", value: String(m.pro.draft), sub: "not yet sent", icon: FileText, accent: "from-[#8a847a] to-[#5f5a52]" },
    { label: "Sent", value: String(m.pro.sent), sub: "awaiting payment", icon: ArrowUpRight, accent: "from-teal to-[#6f5326]" },
    { label: "Invoiced", value: String(m.pro.converted), sub: "tax invoice issued", icon: FileCheck, accent: "from-[#d9bd8a] to-[#a8844b]" },
  ];

  return (
    <div>
      <DashboardHero name={session?.name || session?.email || ""} />

      {/* Booking Order pipeline */}
      <div className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted">Booking Orders</div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {boStats.map((s) => {
          const Icon = s.icon;
          return (
            <Link key={s.label} href={s.href} className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-teal/40 hover:shadow-[0_18px_40px_-24px_rgba(154,119,65,0.45)]">
              <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${s.accent}`} />
              <div className="flex items-start justify-between">
                <div className="text-xs font-medium uppercase tracking-wide text-muted">{s.label}</div>
                <div className={`grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br ${s.accent} text-white`}><Icon size={16} /></div>
              </div>
              <div className="mt-3 font-display text-2xl font-semibold text-heading tnum">{s.value}</div>
              <div className="mt-1 text-xs text-muted">{s.sub}</div>
            </Link>
          );
        })}
      </div>

      {/* Proforma invoice status */}
      <div className="mb-2 mt-6 text-xs font-semibold uppercase tracking-wide text-muted">Proforma Invoices</div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {proStats.map((s) => {
          const Icon = s.icon;
          return (
            <Link key={s.label} href="/proforma-invoices" className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-teal/40 hover:shadow-[0_18px_40px_-24px_rgba(154,119,65,0.45)]">
              <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${s.accent}`} />
              <div className="flex items-start justify-between">
                <div className="text-xs font-medium uppercase tracking-wide text-muted">{s.label}</div>
                <div className={`grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br ${s.accent} text-white`}><Icon size={16} /></div>
              </div>
              <div className="mt-3 font-display text-2xl font-semibold text-heading tnum">{s.value}</div>
              <div className="mt-1 text-xs text-muted">{s.sub}</div>
            </Link>
          );
        })}
      </div>

      {/* Money stat cards — finance roles only */}
      {includeFinance && (<>
      <div className="mb-2 mt-6 text-xs font-semibold uppercase tracking-wide text-muted">Finance</div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <Link key={s.label} href={s.href} className="group relative overflow-hidden rounded-2xl border border-line bg-surface p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-teal/40 hover:shadow-[0_18px_40px_-24px_rgba(154,119,65,0.45)]">
              <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${s.accent}`} />
              <div className="flex items-start justify-between">
                <div className="text-xs font-medium uppercase tracking-wide text-muted">{s.label}</div>
                <div className={`grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br ${s.accent} text-white`}>
                  <Icon size={16} />
                </div>
              </div>
              <div className="mt-3 font-display text-2xl font-semibold text-heading tnum">{s.value}</div>
              <div className="mt-1 text-xs text-muted">{s.sub}</div>
            </Link>
          );
        })}
      </div>

      {/* Charts */}
      <div className="mt-5 grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-line bg-surface p-5">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-heading">Aging — receivables vs payables</h2>
          </div>
          <AgingChart data={m.aging} />
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="mb-2 font-display text-lg font-semibold text-heading">Cash by account</h2>
          <CashDonut data={m.cashByAccount} />
        </div>
      </div>
      </>)}

      {/* Recent booking orders */}
      <div className="mt-5 rounded-2xl border border-line bg-surface">
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="font-display text-lg font-semibold text-heading">Recent booking orders</h2>
          <Link href="/booking-orders" className="text-xs font-medium text-teal-ink hover:underline">View all →</Link>
        </div>
        {m.recentBos.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-muted">No booking orders yet. <Link href="/booking-orders/new" className="text-teal-ink hover:underline">Create one</Link>.</div>
        ) : (
          <div className="divide-y divide-line">
            {m.recentBos.map((b) => (
              <Link key={b.id} href={`/booking-orders/${b.id}`} className="flex items-baseline justify-between gap-3 px-5 py-3 hover:bg-bg">
                <div className="min-w-0">
                  <span className="font-medium text-heading tnum">{b.number}</span>
                  <span className="ml-2 text-xs text-muted">{b.party} · <span className="capitalize">{b.status}</span> · {b.date}</span>
                </div>
                <span className="tnum whitespace-nowrap font-medium text-heading">{b.currency} {formatFils(b.total, { withSymbol: false })}</span>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Recent + quick actions */}
      <div className="mt-5 grid grid-cols-1 lg:grid-cols-3 gap-4">
        {includeFinance && (
        <div className="lg:col-span-2 rounded-2xl border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <h2 className="font-display text-lg font-semibold text-heading">Recent documents</h2>
          </div>
          {m.recent.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-muted">No documents yet.</div>
          ) : (
            <div className="divide-y divide-line">
              {m.recent.map((r, i) => (
                <Link key={i} href={r.href} className="flex flex-col gap-0.5 px-5 py-3 hover:bg-bg">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-medium text-heading tnum">{r.number}</span>
                    <span className="tnum font-medium text-heading whitespace-nowrap">{formatFils(r.total)}</span>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 text-xs text-muted">
                    <span className="min-w-0 truncate">{r.type} · {r.party}</span>
                    <span className="tnum whitespace-nowrap">{r.date}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
        )}
        <div className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="mb-3 font-display text-lg font-semibold text-heading">Quick actions</h2>
          <div className="space-y-2">
            {(salesperson
              ? [
                  { href: "/booking-orders/new", label: "New booking order", icon: ClipboardList },
                  { href: "/proforma-invoices/new", label: "New proforma invoice", icon: FileCheck },
                ]
              : [
              { href: "/booking-orders/new", label: "New booking order", icon: ClipboardList },
              { href: "/proforma-invoices/new", label: "New proforma invoice", icon: FileCheck },
              { href: "/rate-cards/new", label: "New rate card", icon: Tags },
              { href: "/invoices/new", label: "New invoice", icon: FileText },
              { href: "/purchase-orders/new", label: "New purchase order", icon: ShoppingCart },
              { href: "/receipts/new", label: "Record receipt", icon: Plus },
            ]).map((a) => {
              const Icon = a.icon;
              return (
                <Link key={a.href} href={a.href} className="flex items-center gap-2.5 rounded-lg border border-line-2 bg-surface px-3 py-2.5 text-sm font-medium text-fg transition-colors hover:bg-bg">
                  <Icon size={16} className="text-teal-ink" />
                  {a.label}
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function DashboardHero({ name }: { name: string }) {
  // Dubai time for the greeting.
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Dubai" }).format(now));
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const today = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dubai" }).format(now);
  const first = name.includes("@") ? name.split("@")[0] : name.split(" ")[0];
  return (
    <div className="relative mb-8 overflow-hidden rounded-3xl bg-[#0b0b0c] px-7 py-8 text-white sm:px-10 sm:py-10">
      <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(184,149,92,0.45),transparent_65%)] blur-2xl" />
      <div className="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(125,95,46,0.35),transparent_65%)] blur-2xl" />
      <div className="ms-grid" />
      <div className="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#d6b77d]">{today}</div>
          <h1 className="mt-3 font-display text-[32px] font-semibold leading-tight sm:text-[40px]">
            {greeting}{first ? <>, <span className="italic text-[#e9d6b0]">{first}</span></> : null}
          </h1>
          <p className="mt-2 max-w-lg text-sm text-white/60">Your bookings, proformas and revenue across every Mindset Media asset, at a glance.</p>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/mindset-logo-white.png" alt="" aria-hidden className="hidden h-12 w-auto opacity-90 md:block" />
      </div>
    </div>
  );
}
