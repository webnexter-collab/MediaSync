"use client";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
  PieChart,
  Pie,
  Legend,
} from "recharts";

// Monochrome + gold palette; mid-tones so the marks read on light and dark backgrounds.
const GOLD = "#a8844b";
const CHAMPAGNE = "#d9bd8a";
const STONE = "#6f6a62";
const GRID = "rgba(128,120,110,0.18)";
const TICK = "#8a847a";
const tooltipStyle = {
  borderRadius: 12,
  border: "1px solid var(--color-line)",
  background: "var(--color-surface)",
  color: "var(--color-fg)",
  fontSize: 12,
  boxShadow: "0 12px 30px -12px rgba(0,0,0,0.25)",
};

const aed = (n: number) => `AED ${n.toLocaleString("en-AE", { maximumFractionDigits: 0 })}`;

export function AgingChart({ data }: { data: { bucket: string; Receivables: number; Payables: number }[] }) {
  return (
    <div style={{ width: "100%", height: 260 }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }} barGap={4}>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
          <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: TICK }} axisLine={{ stroke: GRID }} tickLine={false} />
          <YAxis tick={{ fontSize: 11, fill: TICK }} axisLine={false} tickLine={false} width={44}
            tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`)} />
          <Tooltip formatter={(value) => aed(Number(value))} contentStyle={tooltipStyle} cursor={{ fill: "rgba(168,132,75,0.08)" }} />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: 6 }} />
          <Bar dataKey="Receivables" fill={GOLD} radius={[6, 6, 0, 0]} maxBarSize={34} />
          <Bar dataKey="Payables" fill={STONE} radius={[6, 6, 0, 0]} maxBarSize={34} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CashDonut({ data }: { data: { name: string; value: number }[] }) {
  const palette = [GOLD, CHAMPAGNE, STONE, "#c9c2b5", "#7d5f2e", "#e9dcc2"];
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total <= 0) {
    return <div className="grid h-[220px] place-items-center text-sm text-muted">No account balances yet</div>;
  }
  return (
    <div style={{ width: "100%", height: 220 }}>
      <ResponsiveContainer>
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={54} outerRadius={82} paddingAngle={2} stroke="none">
            {data.map((_, i) => (
              <Cell key={i} fill={palette[i % palette.length]} />
            ))}
          </Pie>
          <Tooltip formatter={(value) => aed(Number(value))} contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
