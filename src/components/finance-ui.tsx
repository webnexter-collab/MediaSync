import Link from "next/link";
import { MONTHS } from "@/lib/reporting";

const sel = "field h-9 rounded-lg border border-line-2 bg-surface px-2.5 text-sm";

/** Year + month toggles (GET form). No months ticked = the year's active months. */
export function PeriodFilter({
  basePath,
  year,
  months,
  years,
  units,
  bu,
}: {
  basePath: string;
  year: number;
  months: number[];
  years: number[];
  units?: { id: number; name: string }[];
  bu?: string;
}) {
  return (
    <form method="get" className="mb-6 flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 lg:flex-row lg:items-end">
      <div className="flex gap-3">
        <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
          <span className="mb-1 block">Year</span>
          <select name="year" defaultValue={String(year)} className={sel}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        {units && (
          <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            <span className="mb-1 block">Business unit</span>
            <select name="bu" defaultValue={bu ?? "all"} className={sel}>
              <option value="all">All units</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="flex-1">
        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">Months</div>
        <div className="flex flex-wrap gap-1.5">
          {MONTHS.map((m, i) => (
            <label key={m} className="flex cursor-pointer items-center rounded-md border border-line-2 bg-surface px-2.5 py-1.5 text-xs has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-white">
              <input type="checkbox" name="m" value={i + 1} defaultChecked={months.includes(i + 1)} className="sr-only" />
              {m}
            </label>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        <button className="inline-flex h-9 items-center rounded-lg bg-ink px-4 text-sm font-semibold text-white hover:bg-ink-2">Apply</button>
        <Link href={basePath} className="inline-flex h-9 items-center rounded-lg border border-line-2 bg-surface px-3 text-sm font-medium hover:bg-bg">Reset</Link>
      </div>
    </form>
  );
}

export function StatTile({ label, value, sub, tone = "plain" }: { label: string; value: string; sub?: string; tone?: "plain" | "dark" | "gold" }) {
  const cls =
    tone === "dark"
      ? "bg-[#0b0b0c] text-white border-transparent"
      : tone === "gold"
        ? "bg-gradient-to-br from-[#d9bd8a] to-[#a8844b] text-[#0b0b0c] border-transparent"
        : "bg-surface border-line";
  const subCls = tone === "dark" ? "text-white/55" : tone === "gold" ? "text-black/60" : "text-muted";
  const labelCls = tone === "dark" ? "text-[#d6b77d]" : tone === "gold" ? "text-black/65" : "text-muted";
  return (
    <div className={`rounded-2xl border p-5 ${cls}`}>
      <div className={`text-[11px] font-semibold uppercase tracking-[0.16em] ${labelCls}`}>{label}</div>
      <div className="mt-2 font-display text-[26px] font-semibold leading-none tnum">{value}</div>
      {sub && <div className={`mt-2 text-xs ${subCls}`}>{sub}</div>}
    </div>
  );
}

export const aed = (fils: number) =>
  (fils / 100).toLocaleString("en-AE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const pct = (part: number, whole: number) => (whole ? `${((part / whole) * 100).toFixed(1)}%` : "—");
