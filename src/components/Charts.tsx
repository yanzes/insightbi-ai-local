"use client";

// Gráficos del reporte (Recharts). Todo lo que muestran viene de ReportData,
// que a su vez se calcula con consultas SQL agregadas sobre ./data/insightbi.db.

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  formatCompactCurrency,
  formatCurrency,
  formatNumber,
  shortProductLabel,
} from "@/lib/format";
import type { CategoryRow, MonthRow, ProductRow, SegmentRow } from "@/lib/report-types";

export const CHART_COLORS = ["#2563eb", "#0ea5e9", "#6366f1", "#f59e0b", "#10b981", "#f43f5e"];

type TipDatum = { fullName?: string; name?: string };
type TipItem = { name?: string | number; value?: number | string; payload?: TipDatum };
type TipProps = { active?: boolean; payload?: TipItem[]; label?: string | number; money?: boolean; suffix?: string };

function ChartTip({ active, payload, label, money, suffix }: TipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const first = payload[0];
  const title = first?.payload?.fullName ?? String(label ?? first?.name ?? "");
  const raw = Number(first?.value ?? 0);
  return (
    <div className="chart-tip">
      <div className="chart-tip-title">{title}</div>
      <div className="chart-tip-value">
        {money ? formatCurrency(raw) : `${formatNumber(raw)}${suffix ? ` ${suffix}` : ""}`}
      </div>
    </div>
  );
}

export function RevenueByProductChart({ rows }: { rows: ProductRow[] }) {
  const data = rows.map((p) => ({
    name: shortProductLabel(p.product),
    fullName: p.product,
    revenue: p.revenue,
  }));
  const height = Math.max(220, data.length * 46 + 20);
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 26, left: 4, bottom: 0 }}>
          <CartesianGrid horizontal={false} stroke="#e2e8f0" strokeDasharray="4 4" />
          <XAxis
            type="number"
            tickFormatter={(v) => formatCompactCurrency(Number(v))}
            tick={{ fontSize: 11, fill: "#64748b" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={124}
            tick={{ fontSize: 11.5, fill: "#334155", fontWeight: 600 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(37, 99, 235, 0.06)" }}
            content={(props) => <ChartTip {...(props as unknown as TipProps)} money />}
          />
          <Bar dataKey="revenue" fill="#2563eb" radius={[0, 6, 6, 0]} barSize={20} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function UnitsByProductChart({ rows }: { rows: ProductRow[] }) {
  const data = rows.map((p) => ({
    name: shortProductLabel(p.product),
    fullName: p.product,
    units: p.units,
  }));
  return (
    <div style={{ width: "100%", height: 250 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 22, right: 10, left: -12, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#e2e8f0" strokeDasharray="4 4" />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 11, fill: "#475569" }}
            interval={0}
            axisLine={{ stroke: "#cbd5e1" }}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: "#64748b" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(14, 165, 233, 0.08)" }}
            content={(props) => <ChartTip {...(props as unknown as TipProps)} suffix="unidades" />}
          />
          <Bar
            dataKey="units"
            fill="#0ea5e9"
            radius={[6, 6, 0, 0]}
            barSize={40}
            label={{ position: "top", fill: "#0f172a", fontSize: 11.5, fontWeight: 700 }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MonthlyRevenueChart({ rows }: { rows: MonthRow[] }) {
  const data = rows.map((m) => ({ name: m.label, fullName: m.label, revenue: m.revenue }));
  return (
    <div style={{ width: "100%", height: 250 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 18, right: 10, left: -4, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#e2e8f0" strokeDasharray="4 4" />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 10.5, fill: "#475569" }}
            interval={0}
            axisLine={{ stroke: "#cbd5e1" }}
            tickLine={false}
          />
          <YAxis
            tickFormatter={(v) => formatCompactCurrency(Number(v))}
            tick={{ fontSize: 11, fill: "#64748b" }}
            axisLine={false}
            tickLine={false}
            width={62}
          />
          <Tooltip
            cursor={{ fill: "rgba(37, 99, 235, 0.06)" }}
            content={(props) => <ChartTip {...(props as unknown as TipProps)} money />}
          />
          <Bar dataKey="revenue" fill="#2563eb" radius={[6, 6, 0, 0]} maxBarSize={34} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

type DonutDatum = { name: string; value: number };

export function CategoryDonut({
  rows,
  total,
}: {
  rows: CategoryRow[];
  total: number;
}) {
  const data: DonutDatum[] = rows.map((c) => ({ name: c.category, value: c.revenue }));
  return (
    <div className="donut-wrap">
      <div className="donut-chart">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="62%"
              outerRadius="88%"
              paddingAngle={2}
              stroke="#ffffff"
              strokeWidth={2}
            >
              {data.map((entry, i) => (
                <Cell key={entry.name} fill={CHART_COLORS[i % CHART_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              content={(props) => {
                const p = props as unknown as { active?: boolean; payload?: { name?: string; value?: number }[] };
                if (!p.active || !p.payload || p.payload.length === 0) return null;
                const item = p.payload[0];
                const val = Number(item.value ?? 0);
                return (
                  <div className="chart-tip">
                    <div className="chart-tip-title">{item.name}</div>
                    <div className="chart-tip-value">{formatCurrency(val)}</div>
                    <div className="chart-tip-sub">
                      {total > 0 ? `${((val / total) * 100).toFixed(1).replace(".", ",")} % del total` : ""}
                    </div>
                  </div>
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-center">
          <span>Total</span>
          <strong>{formatCurrency(total)}</strong>
        </div>
      </div>
    </div>
  );
}

export function SegmentDonut({ rows, total }: { rows: SegmentRow[]; total: number }) {
  const data: DonutDatum[] = rows.map((s) => ({ name: s.segment, value: s.revenue }));
  return (
    <div className="donut-wrap">
      <div className="donut-chart">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="62%"
              outerRadius="88%"
              paddingAngle={2}
              stroke="#ffffff"
              strokeWidth={2}
            >
              {data.map((entry, i) => (
                <Cell key={entry.name} fill={CHART_COLORS[i % CHART_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              content={(props) => {
                const p = props as unknown as { active?: boolean; payload?: { name?: string; value?: number }[] };
                if (!p.active || !p.payload || p.payload.length === 0) return null;
                const item = p.payload[0];
                const val = Number(item.value ?? 0);
                return (
                  <div className="chart-tip">
                    <div className="chart-tip-title">{item.name}</div>
                    <div className="chart-tip-value">{formatCurrency(val)}</div>
                    <div className="chart-tip-sub">
                      {total > 0 ? `${((val / total) * 100).toFixed(1).replace(".", ",")} % del total` : ""}
                    </div>
                  </div>
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="donut-center">
          <span>Total</span>
          <strong>{formatCurrency(total)}</strong>
        </div>
      </div>
    </div>
  );
}
