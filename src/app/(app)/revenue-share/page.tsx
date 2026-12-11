import { PageHeader, Card } from "@/components/ui";
import { PeriodFilter, StatTile, aed, pct } from "@/components/finance-ui";
import { parseMonths } from "@/lib/report-dimensions";
import { activeMonths, loadRevenueShare } from "@/lib/finance";
import { getReportBusinessUnits, MONTHS } from "@/lib/reporting";
import { getSession } from "@/lib/auth";
import { canSeeFinance, isDemo } from "@/lib/session";
import { setAgencyGroupVr, setRevenueSharePct } from "@/actions/finance";

export const dynamic = "force-dynamic";

const inp = "field h-8 w-20 rounded-md border border-line-2 bg-surface px-2 text-right text-sm tnum";
const th = "px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted";
const td = "px-5 py-3";

export default async function RevenueSharePage({ searchParams }: { searchParams: Promise<{ year?: string; m?: string | string[]; bu?: string }> }) {
  const sp = await searchParams;
  const session = await getSession();
  const canEdit = canSeeFinance(session?.role) && !isDemo(session?.role);
  const now = new Date().getFullYear();
  const year = Number(sp.year) || now;
  const picked = parseMonths(sp.m);
  const months = picked.length ? picked : await activeMonths(year);
  const buId = sp.bu && sp.bu !== "all" ? Number(sp.bu) : null;
  const [units, rs] = await Promise.all([getReportBusinessUnits(), loadRevenueShare({ year, months, buId })]);
  const periodLabel = `${months.map((m) => MONTHS[m - 1]).join(", ")} ${year}`;
  const partnerPct = 100 - rs.sharePct;
  const vrGroups = rs.groups.filter((g) => g.vrPct);
  const otherSpend = rs.groups.filter((g) => !g.vrPct).reduce((s, g) => s + g.spendFils, 0);

  return (
    <div>
      <PageHeader title="Revenue Share" subtitle={`The ${rs.sharePct}/${partnerPct} revenue split, agency volume rebates, and what is left of Mindset's share after payroll and expenses.`} />
      <PeriodFilter basePath="/revenue-share" year={year} months={months} years={[now - 1, now, now + 1]} units={units} bu={sp.bu} />

      <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile tone="dark" label="Total revenue" value={`AED ${aed(rs.totalFils)}`} sub={periodLabel} />
        <StatTile tone="gold" label={`Mindset share · ${rs.sharePct}%`} value={`AED ${aed(rs.shareFils)}`} sub="Before VR and costs" />
        <StatTile label={`Partner share · ${partnerPct}%`} value={`AED ${aed(rs.partnerFils)}`} />
        <StatTile label="Balance of Mindset share" value={`AED ${aed(rs.balanceFils)}`} sub={`${pct(rs.balanceFils, rs.shareFils)} of the ${rs.sharePct}% share`} />
      </div>

      {canEdit && (
        <form action={setRevenueSharePct} className="mb-8 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface px-5 py-4 text-sm">
          <span className="font-medium text-heading">Mindset share of revenue</span>
          <input name="pct" defaultValue={rs.sharePct} className={inp} inputMode="decimal" />
          <span className="text-muted">% — the partner receives the rest.</span>
          <button className="ml-auto inline-flex h-8 items-center rounded-lg bg-ink px-3 text-xs font-semibold text-white hover:bg-ink-2">Save split</button>
        </form>
      )}

      <h2 className="mb-3 font-display text-xl font-semibold text-heading">Agency VR (volume rebate) on spend</h2>
      <Card>
        <table className="w-full text-sm">
          <thead className="border-b border-line bg-bg/60">
            <tr>
              <th className={th}>Agency group</th>
              <th className={th + " text-right"}>Spend (AED)</th>
              <th className={th + " text-right"}>VR %</th>
              <th className={th + " text-right"}>VR amount (AED)</th>
              <th className={th + " text-right"}>% of revenue</th>
            </tr>
          </thead>
          <tbody>
            {rs.groups.map((g) => (
              <tr key={g.name} className="border-b border-line last:border-0">
                <td className={td + " font-medium text-heading"}>{g.name}</td>
                <td className={td + " text-right tnum"}>{aed(g.spendFils)}</td>
                <td className={td + " text-right"}>
                  {canEdit && g.id ? (
                    <form action={setAgencyGroupVr.bind(null, g.id)} className="flex items-center justify-end gap-1.5">
                      <input name="vr" defaultValue={g.vrPct ?? ""} placeholder="—" className={inp} inputMode="decimal" />
                      <button className="h-8 rounded-md border border-line-2 px-2 text-xs font-medium hover:bg-bg">Set</button>
                    </form>
                  ) : (
                    <span className="tnum">{g.vrPct ? `${g.vrPct}%` : "—"}</span>
                  )}
                </td>
                <td className={td + " text-right tnum"}>{g.vrFils ? aed(g.vrFils) : "—"}</td>
                <td className={td + " text-right tnum text-muted"}>{pct(g.spendFils, rs.totalFils)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-heading/20 font-semibold">
            <tr>
              <td className={td}>Groups with VR ({vrGroups.length})</td>
              <td className={td + " text-right tnum"}>{aed(vrGroups.reduce((s, g) => s + g.spendFils, 0))}</td>
              <td className={td + " text-right tnum"}>{pct(rs.vrTotalFils, rs.totalFils)}</td>
              <td className={td + " text-right tnum"}>{aed(rs.vrTotalFils)}</td>
              <td className={td + " text-right tnum"}>{pct(vrGroups.reduce((s, g) => s + g.spendFils, 0), rs.totalFils)}</td>
            </tr>
            <tr className="text-muted">
              <td className={td}>Other spend (no VR)</td>
              <td className={td + " text-right tnum"}>{aed(otherSpend)}</td>
              <td className={td} />
              <td className={td} />
              <td className={td + " text-right tnum"}>{pct(otherSpend, rs.totalFils)}</td>
            </tr>
          </tfoot>
        </table>
      </Card>

      <h2 className="mb-3 mt-10 font-display text-xl font-semibold text-heading">{rs.sharePct}% share — balance after VR, salaries and expenses</h2>
      <Card>
        <table className="w-full text-sm">
          <thead className="border-b border-line bg-bg/60">
            <tr>
              <th className={th}>Item</th>
              <th className={th + " text-right"}>Amount (AED)</th>
              <th className={th + " text-right"}>% of share</th>
              <th className={th}>Source</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-line">
              <td className={td + " font-medium text-heading"}>{rs.sharePct}% share (revenue)</td>
              <td className={td + " text-right tnum"}>{aed(rs.shareFils)}</td>
              <td className={td + " text-right tnum"}>100.0%</td>
              <td className={td + " text-muted"}>Booking orders</td>
            </tr>
            <tr className="border-b border-line">
              <td className={td}>Less: Agency VR</td>
              <td className={td + " text-right tnum text-danger"}>({aed(rs.vrTotalFils)})</td>
              <td className={td + " text-right tnum"}>{pct(-rs.vrTotalFils, rs.shareFils)}</td>
              <td className={td + " text-muted"}>VR table above</td>
            </tr>
            {rs.costs.byCategory.map((c) => (
              <tr key={c.category} className="border-b border-line">
                <td className={td}>Less: {c.category}</td>
                <td className={td + " text-right tnum " + (c.total ? "text-danger" : "text-muted")}>{c.total ? `(${aed(c.total)})` : "0.00"}</td>
                <td className={td + " text-right tnum"}>{pct(-c.total, rs.shareFils)}</td>
                <td className={td + " text-muted"}>{c.category === "Salaries" ? "Payroll register" : "Expense ledger"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="font-semibold">
            <tr className="border-t border-line">
              <td className={td}>Total deductions</td>
              <td className={td + " text-right tnum text-danger"}>({aed(rs.vrTotalFils + rs.costs.total)})</td>
              <td className={td + " text-right tnum"}>{pct(-(rs.vrTotalFils + rs.costs.total), rs.shareFils)}</td>
              <td className={td} />
            </tr>
            <tr className="bg-[#0b0b0c] text-white">
              <td className={td + " font-display text-base"}>Balance of {rs.sharePct}% share</td>
              <td className={td + " text-right font-display text-base tnum text-[#e9d6b0]"}>AED {aed(rs.balanceFils)}</td>
              <td className={td + " text-right tnum"}>{pct(rs.balanceFils, rs.shareFils)}</td>
              <td className={td} />
            </tr>
          </tfoot>
        </table>
      </Card>
      <p className="mt-3 text-xs text-muted">
        Spend is the net booked revenue (ex-VAT, AED) of approved or later booking orders, by revenue month. Salaries come from the payroll register;
        other costs from the expense ledger, for the same months.
      </p>
    </div>
  );
}
