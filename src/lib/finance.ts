import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { agencyGroups, companies, employees, expenses } from "@/db/schema";
import { fetchApprovedBookings } from "@/lib/reporting";

const COMPANY_ID = 1;

/** Expense ledger categories (salaries come from the payroll register, not the ledger). */
export const EXPENSE_CATEGORIES = ["Office Rent", "Office Expenses", "Insurance", "Visa Cost", "Misc Expenses"] as const;
export const PAYMENT_MODES = ["Bank Transfer", "Cheque", "Cash", "Card"] as const;

export type Employee = typeof employees.$inferSelect;

export const grossFils = (e: Pick<Employee, "basicFils" | "housingFils" | "transportFils" | "otherFils">) =>
  e.basicFils + e.housingFils + e.transportFils + e.otherFils;

const pad = (n: number) => String(n).padStart(2, "0");
const monthStart = (y: number, m: number) => `${y}-${pad(m)}-01`;
const monthEnd = (y: number, m: number) => `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;

/** Employee is on payroll for a month if joined by month-end and not exited before month start. */
export function onPayroll(e: Pick<Employee, "joiningDate" | "exitDate">, y: number, m: number): boolean {
  if (e.joiningDate && e.joiningDate > monthEnd(y, m)) return false;
  if (e.exitDate && e.exitDate < monthStart(y, m)) return false;
  return true;
}

export function payrollForMonth(list: Employee[], y: number, m: number): number {
  return list.reduce((s, e) => s + (onPayroll(e, y, m) ? grossFils(e) : 0), 0);
}

export async function loadEmployees(): Promise<Employee[]> {
  return db.select().from(employees).where(eq(employees.companyId, COMPANY_ID)).orderBy(asc(employees.name));
}

/** Expense ledger totals per category per month (1-12) for a year. */
export async function loadExpenseTotals(year: number): Promise<Map<string, Map<number, number>>> {
  const rows = await db
    .select({
      category: expenses.category,
      month: sql<number>`extract(month from ${expenses.expenseDate})::int`,
      total: sql<string>`sum(${expenses.amountFils})`,
    })
    .from(expenses)
    .where(and(eq(expenses.companyId, COMPANY_ID), sql`extract(year from ${expenses.expenseDate}) = ${year}`))
    .groupBy(expenses.category, sql`2`);
  const out = new Map<string, Map<number, number>>();
  for (const r of rows) {
    if (!out.has(r.category)) out.set(r.category, new Map());
    out.get(r.category)!.set(Number(r.month), Number(r.total) || 0);
  }
  return out;
}

export type CostSummary = {
  months: number[];
  /** category → month → fils; includes "Salaries" first. */
  byCategory: { category: string; perMonth: Map<number, number>; total: number }[];
  perMonthTotal: Map<number, number>;
  total: number;
};

/** Salaries (from payroll) + ledger categories for the given months of a year. */
export async function loadCostSummary(year: number, months: number[]): Promise<CostSummary> {
  const [staff, ledger] = await Promise.all([loadEmployees(), loadExpenseTotals(year)]);
  const cats: string[] = ["Salaries", ...EXPENSE_CATEGORIES];
  // Any ledger category outside the standard list still gets its own row.
  for (const c of ledger.keys()) if (!cats.includes(c)) cats.push(c);
  const byCategory = cats.map((category) => {
    const perMonth = new Map<number, number>();
    for (const m of months) {
      perMonth.set(m, category === "Salaries" ? payrollForMonth(staff, year, m) : ledger.get(category)?.get(m) ?? 0);
    }
    return { category, perMonth, total: [...perMonth.values()].reduce((a, b) => a + b, 0) };
  });
  const perMonthTotal = new Map<number, number>();
  for (const m of months) perMonthTotal.set(m, byCategory.reduce((s, c) => s + (c.perMonth.get(m) ?? 0), 0));
  return { months, byCategory, perMonthTotal, total: byCategory.reduce((s, c) => s + c.total, 0) };
}

export async function getRevenueSharePct(): Promise<number> {
  const [c] = await db.select({ pct: companies.revenueSharePct }).from(companies).where(eq(companies.id, COMPANY_ID));
  return Number(c?.pct ?? 30);
}

export type RevenueShare = {
  totalFils: number;
  sharePct: number;
  shareFils: number;
  partnerFils: number;
  groups: { id: number | null; name: string; spendFils: number; vrPct: number | null; vrFils: number }[];
  vrTotalFils: number;
  costs: CostSummary;
  balanceFils: number;
};

/** The Revenue Share tab: 30/70 split, agency VR on spend, then the share balance after costs. AED. */
export async function loadRevenueShare(opts: { year: number; months: number[]; buId?: number | null }): Promise<RevenueShare> {
  const [{ rows }, sharePct, groupRows] = await Promise.all([
    fetchApprovedBookings({ year: opts.year, months: opts.months, buId: opts.buId ?? null, currency: "AED" }),
    getRevenueSharePct(),
    db.select({ id: agencyGroups.id, name: agencyGroups.name, vrPct: agencyGroups.vrPct })
      .from(agencyGroups).where(eq(agencyGroups.companyId, COMPANY_ID)),
  ]);
  const totalFils = rows.reduce((s, r) => s + r.revenueFils, 0);
  const shareFils = Math.round((totalFils * sharePct) / 100);

  const spend = new Map<string, number>();
  for (const r of rows) {
    const g = r.agencyGroup ?? "(No group)";
    spend.set(g, (spend.get(g) ?? 0) + r.revenueFils);
  }
  const byName = new Map(groupRows.map((g) => [g.name, g]));
  const names = new Set([...groupRows.map((g) => g.name), ...spend.keys()]);
  const groups = [...names].map((name) => {
    const g = byName.get(name);
    const vrPct = g?.vrPct != null ? Number(g.vrPct) : null;
    const spendFils = spend.get(name) ?? 0;
    return { id: g?.id ?? null, name, spendFils, vrPct, vrFils: vrPct ? Math.round((spendFils * vrPct) / 100) : 0 };
  }).sort((a, b) => b.spendFils - a.spendFils || a.name.localeCompare(b.name));
  const vrTotalFils = groups.reduce((s, g) => s + g.vrFils, 0);

  const costs = await loadCostSummary(opts.year, opts.months);
  return {
    totalFils, sharePct, shareFils, partnerFils: totalFils - shareFils, groups, vrTotalFils, costs,
    balanceFils: shareFils - vrTotalFils - costs.total,
  };
}

/** Months (1-12) of a year that have revenue, ledger entries or payroll — the default view. */
export async function activeMonths(year: number): Promise<number[]> {
  const res = await db.execute(sql`
    select distinct m from (
      select extract(month from coalesce(revenue_month, receipt_date, issue_date))::int as m
        from booking_orders where company_id = ${COMPANY_ID}
        and extract(year from coalesce(revenue_month, receipt_date, issue_date)) = ${year}
      union
      select extract(month from expense_date)::int from expenses
        where company_id = ${COMPANY_ID} and extract(year from expense_date) = ${year}
    ) t order by m`);
  const list = (res.rows as { m: number }[]).map((r) => Number(r.m)).filter((m) => m >= 1 && m <= 12);
  if (list.length) {
    // Fill gaps so the columns run continuously from first to last active month.
    const out: number[] = [];
    for (let m = list[0]; m <= list[list.length - 1]; m++) out.push(m);
    return out;
  }
  return Array.from({ length: 12 }, (_, i) => i + 1);
}

/** Days until a date (negative = past). */
export function daysUntil(iso: string | null, today = new Date()): number | null {
  if (!iso) return null;
  const t = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - t) / 86400000);
}
