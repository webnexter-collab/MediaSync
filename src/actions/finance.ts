"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { agencyGroups, companies, employees, expenses } from "@/db/schema";
import { assertFinanceWrite } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { toFils } from "@/lib/money";

const COMPANY_ID = 1;

/** Finance data (revenue share, payroll, expenses) is Admin / Accounts only. */
const assertFinance = (what = "finance") => assertFinanceWrite(what);

const txt = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : v;
};
const dateOrNull = (f: FormData, k: string) => {
  const v = txt(f, k);
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
};
/** Percentage 0–100 as a numeric string, or null when blank. */
function pctOrNull(f: FormData, k: string): string | null {
  const v = txt(f, k);
  if (v == null) return null;
  const n = Number(v.replace("%", ""));
  if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error("Percent must be between 0 and 100.");
  return String(Math.round(n * 100) / 100);
}
const money = (f: FormData, k: string) => Math.max(0, toFils(String(f.get(k) ?? "0")));

function revalidateFinance() {
  revalidatePath("/revenue-share");
  revalidatePath("/expenses");
  revalidatePath("/employees");
}

/* ---------------- Revenue share settings ---------------- */

export async function setRevenueSharePct(formData: FormData): Promise<void> {
  const s = await assertFinance("revenue share %");
  const pct = pctOrNull(formData, "pct");
  if (pct == null) return;
  await db.update(companies).set({ revenueSharePct: pct }).where(eq(companies.id, COMPANY_ID));
  await audit({ action: "finance.share_changed", userId: s.userId, email: s.email, detail: `revenue share ${pct}%` });
  revalidateFinance();
}

export async function setAgencyGroupVr(groupId: number, formData: FormData): Promise<void> {
  const s = await assertFinance("agency VR %");
  const vr = pctOrNull(formData, "vr");
  await audit({ action: "finance.vr_changed", userId: s.userId, email: s.email, entity: "agency_group", entityId: groupId, detail: `VR ${vr ?? "none"}` });
  await db
    .update(agencyGroups)
    .set({ vrPct: vr })
    .where(and(eq(agencyGroups.id, groupId), eq(agencyGroups.companyId, COMPANY_ID)));
  revalidateFinance();
}

/* ---------------- Employees (payroll register) ---------------- */

function employeeValues(f: FormData) {
  const name = txt(f, "name");
  if (!name) throw new Error("Employee name is required.");
  return {
    name,
    designation: txt(f, "designation"),
    joiningDate: dateOrNull(f, "joiningDate"),
    exitDate: dateOrNull(f, "exitDate"),
    basicFils: money(f, "basic"),
    housingFils: money(f, "housing"),
    transportFils: money(f, "transport"),
    otherFils: money(f, "other"),
    visaExpiry: dateOrNull(f, "visaExpiry"),
    insuranceExpiry: dateOrNull(f, "insuranceExpiry"),
    notes: txt(f, "notes"),
  };
}

export async function createEmployee(formData: FormData): Promise<void> {
  await assertFinance();
  await db.insert(employees).values({ companyId: COMPANY_ID, ...employeeValues(formData) }).onConflictDoNothing();
  revalidateFinance();
}

export async function updateEmployee(id: number, formData: FormData): Promise<void> {
  await assertFinance();
  await db
    .update(employees)
    .set(employeeValues(formData))
    .where(and(eq(employees.id, id), eq(employees.companyId, COMPANY_ID)));
  revalidateFinance();
}

export async function deleteEmployee(id: number): Promise<void> {
  const s = await assertFinance("delete employee");
  await audit({ action: "finance.employee_deleted", userId: s.userId, email: s.email, entity: "employee", entityId: id });
  await db.delete(employees).where(and(eq(employees.id, id), eq(employees.companyId, COMPANY_ID)));
  revalidateFinance();
}

/* ---------------- Expense ledger ---------------- */

export async function createExpense(formData: FormData): Promise<void> {
  await assertFinance();
  const description = txt(formData, "description");
  const category = txt(formData, "category");
  const expenseDate = dateOrNull(formData, "expenseDate");
  const amountFils = money(formData, "amount");
  if (!description || !category || !expenseDate || amountFils <= 0) {
    throw new Error("Description, category, date and a positive amount are required.");
  }
  const employeeId = Number(formData.get("employeeId")) || null;
  await db.insert(expenses).values({
    companyId: COMPANY_ID, description, category, expenseDate, amountFils,
    paymentMode: txt(formData, "paymentMode"), paidTo: txt(formData, "paidTo"),
    employeeId, reference: txt(formData, "reference"),
  });
  revalidateFinance();
}

export async function deleteExpense(id: number): Promise<void> {
  const s = await assertFinance("delete expense");
  await audit({ action: "finance.expense_deleted", userId: s.userId, email: s.email, entity: "expense", entityId: id });
  await db.delete(expenses).where(and(eq(expenses.id, id), eq(expenses.companyId, COMPANY_ID)));
  revalidateFinance();
}
