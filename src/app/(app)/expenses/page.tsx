import Link from "next/link";
import { and, desc, eq, sql } from "drizzle-orm";
import { Trash2 } from "lucide-react";
import { db } from "@/db";
import { employees, expenses } from "@/db/schema";
import { PageHeader, Card, EmptyState } from "@/components/ui";
import { PeriodFilter, StatTile, aed, pct } from "@/components/finance-ui";
import { parseMonths } from "@/lib/report-dimensions";
import { EXPENSE_CATEGORIES, PAYMENT_MODES, activeMonths, grossFils, loadCostSummary, loadEmployees } from "@/lib/finance";
import { MONTHS } from "@/lib/reporting";
import { getSession } from "@/lib/auth";
import { canSeeFinance, isDemo } from "@/lib/session";
import { createExpense, deleteExpense } from "@/actions/finance";

export const dynamic = "force-dynamic";

const COMPANY_ID = 1;
const inp = "field h-9 w-full rounded-lg border border-line-2 bg-surface px-2.5 text-sm";
const lbl = "mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted";
const th = "px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted";
const td = "px-4 py-2.5";

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ year?: string; m?: string | string[] }> }) {
  const sp = await searchParams;
  const session = await getSession();
  const canEdit = canSeeFinance(session?.role) && !isDemo(session?.role);
  const now = new Date().getFullYear();
  const year = Number(sp.year) || now;
  const picked = parseMonths(sp.m);
  const months = picked.length ? picked : await activeMonths(year);

  const [summary, staff, ledger] = await Promise.all([
    loadCostSummary(year, months),
    loadEmployees(),
    db
      .select({
        id: expenses.id, description: expenses.description, category: expenses.category, expenseDate: expenses.expenseDate,
        amountFils: expenses.amountFils, paymentMode: expenses.paymentMode, paidTo: expenses.paidTo,
        reference: expenses.reference, employee: employees.name,
      })
      .from(expenses)
      .leftJoin(employees, eq(employees.id, expenses.employeeId))
      .where(and(
        eq(expenses.companyId, COMPANY_ID),
        sql`extract(year from ${expenses.expenseDate}) = ${year}`,
        sql`extract(month from ${expenses.expenseDate})::int in (${sql.join(months.map((m) => sql`${m}`), sql`, `)})`,
      ))
      .orderBy(desc(expenses.expenseDate), desc(expenses.id)),
  ]);
  const salaries = summary.byCategory.find((c) => c.category === "Salaries")?.total ?? 0;
  const runRate = staff.filter((e) => !e.exitDate).reduce((s, e) => s + grossFils(e), 0);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div>
      <PageHeader
        title="Expenses"
        subtitle="Mindset's running costs: salaries from the payroll register plus every rent, office, insurance, visa and misc payment."
        action={<Link href="/employees" className="inline-flex h-10 items-center rounded-xl border border-line-2 bg-surface px-4 text-sm font-semibold hover:bg-bg">Payroll &amp; staff →</Link>}
      />
      <PeriodFilter basePath="/expenses" year={year} months={months} years={[now - 1, now, now + 1]} />

      <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile tone="dark" label="Total expenses" value={`AED ${aed(summary.total)}`} sub={`${months.map((m) => MONTHS[m - 1]).join(", ")} ${year}`} />
        <StatTile label="Payroll" value={`AED ${aed(salaries)}`} sub={pct(salaries, summary.total) + " of total"} />
        <StatTile label="Operating expenses" value={`AED ${aed(summary.total - salaries)}`} sub="Rent, office, insurance, visa, misc" />
        <StatTile tone="gold" label="Monthly payroll run-rate" value={`AED ${aed(runRate)}`} sub={`${staff.filter((e) => !e.exitDate).length} current staff`} />
      </div>

      <h2 className="mb-3 font-display text-xl font-semibold text-heading">Monthly summary by category</h2>
      <Card>
        <table className="w-full text-sm">
          <thead className="border-b border-line bg-bg/60">
            <tr>
              <th className={th}>Category</th>
              {months.map((m) => <th key={m} className={th + " text-right"}>{MONTHS[m - 1]}</th>)}
              <th className={th + " text-right"}>Total</th>
              <th className={th + " text-right"}>%</th>
            </tr>
          </thead>
          <tbody>
            {summary.byCategory.map((c) => (
              <tr key={c.category} className="border-b border-line">
                <td className={td + " font-medium text-heading"}>{c.category}</td>
                {months.map((m) => <td key={m} className={td + " text-right tnum " + ((c.perMonth.get(m) ?? 0) ? "" : "text-muted")}>{aed(c.perMonth.get(m) ?? 0)}</td>)}
                <td className={td + " text-right font-semibold tnum"}>{aed(c.total)}</td>
                <td className={td + " text-right tnum text-muted"}>{pct(c.total, summary.total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-[#0b0b0c] font-semibold text-white">
              <td className={td}>Total</td>
              {months.map((m) => <td key={m} className={td + " text-right tnum"}>{aed(summary.perMonthTotal.get(m) ?? 0)}</td>)}
              <td className={td + " text-right tnum text-[#e9d6b0]"}>{aed(summary.total)}</td>
              <td className={td + " text-right"}>100%</td>
            </tr>
          </tfoot>
        </table>
      </Card>

      <h2 className="mb-3 mt-10 font-display text-xl font-semibold text-heading">Expense ledger</h2>
      {canEdit && (
        <form action={createExpense} className="mb-4 grid grid-cols-2 gap-3 rounded-2xl border border-line bg-surface p-4 md:grid-cols-4 xl:grid-cols-8">
          <div className="col-span-2"><label className={lbl}>Description *</label><input name="description" required className={inp} placeholder="e.g. Office rent — Q4" /></div>
          <div><label className={lbl}>Category *</label>
            <select name="category" required className={inp}>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
          <div><label className={lbl}>Date *</label><input name="expenseDate" type="date" required defaultValue={today} className={inp} /></div>
          <div><label className={lbl}>Amount AED *</label><input name="amount" required inputMode="decimal" className={inp + " text-right"} placeholder="0.00" /></div>
          <div><label className={lbl}>Payment mode</label>
            <select name="paymentMode" className={inp}><option value="">—</option>{PAYMENT_MODES.map((p) => <option key={p}>{p}</option>)}</select></div>
          <div><label className={lbl}>Paid to / employee</label>
            <input name="paidTo" className={inp} list="staff-list" placeholder="Landlord, vendor…" />
            <datalist id="staff-list">{staff.map((e) => <option key={e.id} value={e.name} />)}</datalist></div>
          <div><label className={lbl}>Ref / invoice #</label><input name="reference" className={inp} /></div>
          <div className="col-span-2 flex items-end md:col-span-4 xl:col-span-8">
            <button className="inline-flex h-9 items-center rounded-lg bg-ink px-4 text-sm font-semibold text-white hover:bg-ink-2">Add expense</button>
          </div>
        </form>
      )}
      <Card>
        {ledger.length === 0 ? (
          <EmptyState title="No expenses logged for this period" hint="Log each rent, office, insurance, visa or misc payment above. Salaries come from the payroll register." />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-line bg-bg/60">
              <tr>
                <th className={th}>Date</th><th className={th}>Description</th><th className={th}>Category</th>
                <th className={th}>Paid to</th><th className={th}>Mode</th><th className={th}>Ref</th>
                <th className={th + " text-right"}>Amount (AED)</th>{canEdit && <th className={th} />}
              </tr>
            </thead>
            <tbody>
              {ledger.map((e) => (
                <tr key={e.id} className="border-b border-line last:border-0 hover:bg-bg">
                  <td className={td + " tnum text-muted"}>{e.expenseDate}</td>
                  <td className={td + " font-medium text-heading"}>{e.description}</td>
                  <td className={td}>{e.category}</td>
                  <td className={td + " text-muted"}>{e.paidTo ?? e.employee ?? "—"}</td>
                  <td className={td + " text-muted"}>{e.paymentMode ?? "—"}</td>
                  <td className={td + " tnum text-muted"}>{e.reference ?? "—"}</td>
                  <td className={td + " text-right tnum"}>{aed(e.amountFils)}</td>
                  {canEdit && (
                    <td className={td + " text-right"}>
                      <form action={deleteExpense.bind(null, e.id)}>
                        <button title="Delete" className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger"><Trash2 size={14} /></button>
                      </form>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
