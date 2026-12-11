import { Trash2 } from "lucide-react";
import { PageHeader, Card, EmptyState, Badge } from "@/components/ui";
import { StatTile, aed } from "@/components/finance-ui";
import { daysUntil, grossFils, loadEmployees, type Employee } from "@/lib/finance";
import { getSession } from "@/lib/auth";
import { canSeeFinance, isDemo } from "@/lib/session";
import { createEmployee, deleteEmployee, updateEmployee } from "@/actions/finance";

export const dynamic = "force-dynamic";

const inp = "field h-9 w-full rounded-lg border border-line-2 bg-surface px-2.5 text-sm";
const lbl = "mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted";
const money = (fils: number) => (fils ? (fils / 100).toFixed(2) : "");

function ExpiryBadge({ label, iso }: { label: string; iso: string | null }) {
  const d = daysUntil(iso);
  if (d == null) return <span className="text-xs text-muted">{label}: —</span>;
  const tone = d < 0 ? "bg-danger/12 text-danger" : d <= 30 ? "bg-teal/15 text-teal-ink" : "bg-good/12 text-good";
  const note = d < 0 ? `expired ${-d}d ago` : d <= 30 ? `in ${d}d` : "valid";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${tone}`}>
      {label} {iso} · {note}
    </span>
  );
}

function EmployeeFields({ e }: { e?: Employee }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
      <div><label className={lbl}>Name *</label><input name="name" required defaultValue={e?.name} className={inp} /></div>
      <div><label className={lbl}>Designation</label><input name="designation" defaultValue={e?.designation ?? ""} className={inp} /></div>
      <div><label className={lbl}>Joining date</label><input name="joiningDate" type="date" defaultValue={e?.joiningDate ?? ""} className={inp} /></div>
      <div><label className={lbl}>Exit date</label><input name="exitDate" type="date" defaultValue={e?.exitDate ?? ""} className={inp} /></div>
      <div><label className={lbl}>Visa expiry</label><input name="visaExpiry" type="date" defaultValue={e?.visaExpiry ?? ""} className={inp} /></div>
      <div><label className={lbl}>Insurance expiry</label><input name="insuranceExpiry" type="date" defaultValue={e?.insuranceExpiry ?? ""} className={inp} /></div>
      <div><label className={lbl}>Basic (AED)</label><input name="basic" inputMode="decimal" defaultValue={money(e?.basicFils ?? 0)} className={inp + " text-right"} placeholder="0.00" /></div>
      <div><label className={lbl}>Housing</label><input name="housing" inputMode="decimal" defaultValue={money(e?.housingFils ?? 0)} className={inp + " text-right"} placeholder="0.00" /></div>
      <div><label className={lbl}>Transport</label><input name="transport" inputMode="decimal" defaultValue={money(e?.transportFils ?? 0)} className={inp + " text-right"} placeholder="0.00" /></div>
      <div><label className={lbl}>Other allowance</label><input name="other" inputMode="decimal" defaultValue={money(e?.otherFils ?? 0)} className={inp + " text-right"} placeholder="0.00" /></div>
      <div className="col-span-2"><label className={lbl}>Notes</label><input name="notes" defaultValue={e?.notes ?? ""} className={inp} /></div>
    </div>
  );
}

export default async function EmployeesPage() {
  const session = await getSession();
  const canEdit = canSeeFinance(session?.role) && !isDemo(session?.role);
  const staff = await loadEmployees();
  const current = staff.filter((e) => !e.exitDate);
  const runRate = current.reduce((s, e) => s + grossFils(e), 0);
  const expiring = staff.filter((e) => [e.visaExpiry, e.insuranceExpiry].some((d) => { const n = daysUntil(d); return n != null && n <= 30; })).length;

  return (
    <div>
      <PageHeader title="Payroll & Staff" subtitle="Salary components, visa and insurance expiry for each employee. Gross monthly pay feeds Expenses and Revenue Share." />

      <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatTile tone="dark" label="Current staff" value={String(current.length)} sub={`${staff.length - current.length} exited`} />
        <StatTile tone="gold" label="Monthly payroll" value={`AED ${aed(runRate)}`} sub="Gross, current staff" />
        <StatTile label="Visa / insurance alerts" value={String(expiring)} sub="Expired or due within 30 days" />
      </div>

      {canEdit && (
        <details className="mb-6 rounded-2xl border border-line bg-surface p-4 [&[open]>summary]:mb-4">
          <summary className="cursor-pointer text-sm font-semibold text-heading">+ Add employee</summary>
          <form action={createEmployee} className="space-y-3">
            <EmployeeFields />
            <button className="inline-flex h-9 items-center rounded-lg bg-ink px-4 text-sm font-semibold text-white hover:bg-ink-2">Add employee</button>
          </form>
        </details>
      )}

      {staff.length === 0 ? (
        <Card><EmptyState title="No employees yet" hint="Add each staff member with their salary components." /></Card>
      ) : (
        <div className="space-y-4">
          {staff.map((e) => (
            <Card key={e.id}>
              <div className="p-5">
                <div className="mb-4 flex flex-wrap items-center gap-3">
                  <div className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-[#e2c48e] to-[#9a7741] font-semibold text-[#0b0b0c]">{e.name.slice(0, 1)}</div>
                  <div className="mr-auto">
                    <div className="font-display text-lg font-semibold text-heading">{e.name}</div>
                    <div className="text-xs text-muted">{e.designation ?? "No designation"}{e.exitDate ? ` · exited ${e.exitDate}` : ""}</div>
                  </div>
                  <ExpiryBadge label="Visa" iso={e.visaExpiry} />
                  <ExpiryBadge label="Insurance" iso={e.insuranceExpiry} />
                  <div className="text-right">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Gross monthly</div>
                    <div className="font-display text-xl font-semibold text-heading tnum">AED {aed(grossFils(e))}</div>
                  </div>
                  {e.exitDate ? <Badge tone="muted">Exited</Badge> : <Badge tone="good">Active</Badge>}
                </div>
                {canEdit ? (
                  <div className="flex items-start gap-2">
                    <form action={updateEmployee.bind(null, e.id)} className="flex-1 space-y-3">
                      <EmployeeFields e={e} />
                      <button className="inline-flex h-9 items-center rounded-lg border border-line-2 bg-surface px-4 text-sm font-semibold hover:bg-bg">Save</button>
                    </form>
                    <form action={deleteEmployee.bind(null, e.id)}>
                      <button title="Delete employee" className="grid h-9 w-9 place-items-center rounded-lg border border-line-2 text-muted hover:text-danger"><Trash2 size={15} /></button>
                    </form>
                  </div>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
