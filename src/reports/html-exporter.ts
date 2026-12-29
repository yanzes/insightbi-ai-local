// Generador de reporte HTML autocontenido (CSS y gráficos SVG embebidos, sin scripts ni recursos externos).
// Se puede usar en el cliente para descargar el archivo .html y también desde el servidor.

import {
  formatCurrency,
  formatNumber,
  formatPercent,
  shortProductLabel,
} from "../lib/format";
import type { ReportData } from "../lib/report-types";

const PALETTE = ["#2563eb", "#0ea5e9", "#6366f1", "#f59e0b", "#10b981", "#f43f5e"];

function esc(value: unknown): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

type BarDatum = { label: string; value: number; display: string };

/** Barras horizontales en SVG (ingresos por producto / cliente). */
function horizontalBarsSvg(rows: BarDatum[], color = "#2563eb"): string {
  const width = 680;
  const rowH = 38;
  const top = 8;
  const labelW = 190;
  const barX = labelW + 10;
  const barMax = 330;
  const height = top * 2 + rows.length * rowH;
  const max = Math.max(...rows.map((r) => r.value), 1);

  const parts: string[] = [];
  rows.forEach((r, i) => {
    const y = top + i * rowH;
    const w = Math.max(3, (r.value / max) * barMax);
    const textY = y + 20;
    parts.push(
      `<text x="${labelW}" y="${textY}" text-anchor="end" font-size="12.5" font-weight="600" fill="#1e293b">${esc(r.label)}</text>`,
    );
    parts.push(
      `<rect x="${barX}" y="${y + 6}" width="${barMax}" height="18" rx="6" fill="#eef2ff"/>`,
    );
    parts.push(
      `<rect x="${barX}" y="${y + 6}" width="${w.toFixed(1)}" height="18" rx="6" fill="${color}"/>`,
    );
    parts.push(
      `<text x="${(barX + barMax + 10).toFixed(1)}" y="${textY}" font-size="12.5" font-weight="700" fill="#0f172a">${esc(r.display)}</text>`,
    );
  });

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Gráfico de barras horizontales" xmlns="http://www.w3.org/2000/svg">${parts.join("")}</svg>`;
}

/** Barras verticales en SVG (unidades vendidas / ventas por mes). */
function verticalBarsSvg(rows: BarDatum[], color = "#2563eb"): string {
  const width = 680;
  const height = 250;
  const left = 20;
  const right = 20;
  const baseline = 190;
  const plotTop = 26;
  const plotH = baseline - plotTop;
  const plotW = width - left - right;
  const max = Math.max(...rows.map((r) => r.value), 1);
  const step = plotW / Math.max(rows.length, 1);
  const barW = Math.min(70, step * 0.52);

  const parts: string[] = [];
  // Líneas guía
  for (let g = 0; g <= 3; g++) {
    const gy = plotTop + (plotH / 3) * g;
    parts.push(`<line x1="${left}" y1="${gy}" x2="${width - right}" y2="${gy}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="4 4"/>`);
  }

  rows.forEach((r, i) => {
    const cx = left + step * i + step / 2;
    const h = Math.max(3, (r.value / max) * plotH);
    const y = baseline - h;
    parts.push(
      `<rect x="${(cx - barW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="6" fill="${color}"/>`,
    );
    parts.push(
      `<text x="${cx.toFixed(1)}" y="${(y - 7).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="700" fill="#0f172a">${esc(r.display)}</text>`,
    );
    // Etiqueta en hasta 2 líneas
    const lines = wrapLabel(r.label, 16, 2);
    lines.forEach((line, li) => {
      parts.push(
        `<text x="${cx.toFixed(1)}" y="${baseline + 18 + li * 14}" text-anchor="middle" font-size="11" fill="#475569">${esc(line)}</text>`,
      );
    });
  });
  parts.push(`<line x1="${left}" y1="${baseline}" x2="${width - right}" y2="${baseline}" stroke="#cbd5e1" stroke-width="1.5"/>`);

  return `<svg viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Gráfico de barras" xmlns="http://www.w3.org/2000/svg">${parts.join("")}</svg>`;
}

function wrapLabel(label: string, maxChars: number, maxLines: number): string[] {
  const words = label.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const next = current ? `${current} ${w}` : w;
    if (next.length <= maxChars || !current) {
      current = next;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1].slice(0, maxChars - 1)}…`;
    return kept;
  }
  return lines;
}

/** Gráfico de anillo en SVG. */
function donutSvg(items: { label: string; value: number; color: string }[]): string {
  const r = 70;
  const c = 2 * Math.PI * r;
  const total = items.reduce((s, it) => s + it.value, 0) || 1;
  let offset = 0;
  const segs: string[] = [];
  items.forEach((it) => {
    const len = (it.value / total) * c;
    segs.push(
      `<circle cx="100" cy="100" r="${r}" fill="none" stroke="${it.color}" stroke-width="26" stroke-dasharray="${len.toFixed(2)} ${(c - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 100 100)"/>`,
    );
    offset += len;
  });
  const circles = segs.length
    ? segs.join("")
    : `<circle cx="100" cy="100" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="26"/>`;
  return `<svg viewBox="0 0 200 200" width="200" height="200" role="img" aria-label="Gráfico de anillo" xmlns="http://www.w3.org/2000/svg"><circle cx="100" cy="100" r="${r}" fill="none" stroke="#eef2ff" stroke-width="26"/>${circles}</svg>`;
}

function legendHtml(items: { label: string; value: number; color: string; display: string; pct: string }[]): string {
  return `<ul class="legend">${items
    .map(
      (it) =>
        `<li><span class="dot" style="background:${it.color}"></span><span class="lg-label">${esc(it.label)}</span><span class="lg-value">${esc(it.display)}</span><span class="lg-pct">${esc(it.pct)}</span></li>`,
    )
    .join("")}</ul>`;
}

function kpiCard(label: string, value: string, sub: string, accent: string, small = false): string {
  return `<div class="kpi" style="border-top-color:${accent}"><div class="kpi-label">${esc(label)}</div><div class="kpi-value${small ? " small" : ""}">${esc(value)}</div><div class="kpi-sub">${esc(sub)}</div></div>`;
}

function tableHtml(headers: string[], rows: string[][], numericFrom = 1): string {
  const head = headers
    .map((h, i) => `<th${i >= numericFrom ? ' class="num"' : ""}>${esc(h)}</th>`)
    .join("");
  const body = rows
    .map(
      (r) =>
        `<tr>${r.map((cell, i) => `<td${i >= numericFrom ? ' class="num"' : ""}>${cell}</td>`).join("")}</tr>`,
    )
    .join("");
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function focusHtml(report: ReportData): string {
  if (report.intent === "monthly_sales" && report.byMonth.length > 0) {
    const chart = verticalBarsSvg(
      report.byMonth.map((m) => ({ label: m.label, value: m.revenue, display: formatCurrency(m.revenue) })),
      "#2563eb",
    );
    const table = tableHtml(
      ["Mes", "Pedidos", "Unidades", "Ingresos"],
      report.byMonth.map((m) => [
        esc(m.label),
        esc(formatNumber(m.orders)),
        esc(formatNumber(m.units)),
        esc(formatCurrency(m.revenue)),
      ]),
    );
    return `<section class="card"><div class="card-head"><div><h2>Ventas totales por mes</h2><p class="sub">Ingresos mensuales en el alcance consultado</p></div></div>${chart}${table}</section>`;
  }

  if (report.intent === "top_customers" && report.byCustomer.length > 0) {
    const rows = report.byCustomer.slice(0, 10).map((c) => [
      esc(c.customer),
      esc(c.segment),
      esc(formatNumber(c.orders)),
      esc(formatNumber(c.units)),
      esc(formatCurrency(c.revenue)),
      `<span class="bar-cell"><span class="bar-fill" style="width:${Math.max(2, c.share * 100).toFixed(1)}%"></span></span> ${esc(formatPercent(c.share))}`,
    ]);
    return `<section class="card"><div class="card-head"><div><h2>Clientes con mayor facturación</h2><p class="sub">Top ${Math.min(10, report.byCustomer.length)} de ${report.byCustomer.length} clientes en el alcance</p></div></div>${tableHtml(
      ["Cliente", "Segmento", "Pedidos", "Unidades", "Ingresos", "% de ingresos"],
      rows,
      2,
    )}</section>`;
  }

  if (report.intent === "segment_distribution" && report.bySegment.length > 0) {
    const items = report.bySegment.map((s, i) => ({
      label: s.segment,
      value: s.revenue,
      color: PALETTE[i % PALETTE.length],
      display: formatCurrency(s.revenue),
      pct: formatPercent(s.share),
    }));
    const table = tableHtml(
      ["Segmento", "Pedidos", "Unidades", "Ingresos", "% de ingresos"],
      report.bySegment.map((s) => [
        esc(s.segment),
        esc(formatNumber(s.orders)),
        esc(formatNumber(s.units)),
        esc(formatCurrency(s.revenue)),
        esc(formatPercent(s.share)),
      ]),
    );
    return `<section class="card"><div class="card-head"><div><h2>Distribución por segmento de cliente</h2><p class="sub">Participación en ingresos</p></div></div><div class="two-col"><div class="donut-wrap">${donutSvg(
      items,
    )}<div class="donut-center"><span>Total</span><strong>${esc(formatCurrency(report.kpis.totalRevenue))}</strong></div></div><div>${legendHtml(items)}${table}</div></div></section>`;
  }

  if (report.intent === "avg_ticket_category" && report.byCategory.length > 0) {
    const table = tableHtml(
      ["Categoría", "Pedidos", "Unidades", "Ingresos", "Ticket promedio", "% de ingresos"],
      report.byCategory.map((c) => [
        esc(c.category),
        esc(formatNumber(c.orders)),
        esc(formatNumber(c.units)),
        esc(formatCurrency(c.revenue)),
        `<strong>${esc(formatCurrency(c.avgTicket))}</strong>`,
        esc(formatPercent(c.share)),
      ]),
    );
    return `<section class="card"><div class="card-head"><div><h2>Ticket promedio por categoría</h2><p class="sub">Ingresos divididos entre pedidos de cada categoría</p></div></div>${table}</section>`;
  }

  return "";
}

export function buildReportHtml(report: ReportData): string {
  const { kpis, byProduct, byCategory } = report;

  const productBars = horizontalBarsSvg(
    byProduct.map((p) => ({
      label: shortProductLabel(p.product),
      value: p.revenue,
      display: formatCurrency(p.revenue),
    })),
    "#2563eb",
  );

  const categoryItems = byCategory.map((c, i) => ({
    label: c.category,
    value: c.revenue,
    color: PALETTE[i % PALETTE.length],
    display: formatCurrency(c.revenue),
    pct: formatPercent(c.share),
  }));

  const unitsBars = verticalBarsSvg(
    byProduct.map((p) => ({
      label: shortProductLabel(p.product),
      value: p.units,
      display: `${formatNumber(p.units)} u.`,
    })),
    "#0ea5e9",
  );

  const kpisHtml = [
    kpiCard("Ingresos totales", formatCurrency(kpis.totalRevenue), `${formatNumber(kpis.orders)} pedidos`, "#2563eb"),
    kpiCard("Unidades vendidas", formatNumber(kpis.unitsSold), `${formatCurrency(kpis.avgTicket)} por pedido`, "#0ea5e9"),
    kpiCard(
      "Producto líder",
      kpis.topProduct ? kpis.topProduct.product : "Sin datos",
      kpis.topProduct ? `${formatCurrency(kpis.topProduct.revenue)} · ${formatPercent(kpis.topProduct.share)} de los ingresos` : "Sin ventas en el alcance",
      "#6366f1",
      true,
    ),
    kpiCard("Ingreso / ticket promedio", formatCurrency(kpis.avgTicket), "Ingresos totales ÷ pedidos", "#10b981"),
  ].join("");

  const chipsHtml = report.filterSummary.length
    ? `<div class="chips">${report.filterSummary.map((f) => `<span class="chip">${esc(f)}</span>`).join("")}</div>`
    : "";

  const detailTable = tableHtml(
    ["Producto", "Categoría", "Unidades", "Ingresos", "Ticket promedio", "% de ingresos"],
    byProduct.map((p) => [
      esc(p.product),
      esc(p.category),
      esc(formatNumber(p.units)),
      esc(formatCurrency(p.revenue)),
      esc(formatCurrency(p.avgTicket)),
      esc(formatPercent(p.share)),
    ]),
  );

  const sqlHtml = report.executedSql
    .map(
      (q) =>
        `<div class="sql-block"><div class="sql-label">${esc(q.label)}${
          Object.keys(q.params).length
            ? ` · parámetros: ${esc(JSON.stringify(q.params))}`
            : " · sin parámetros"
        }</div><pre>${esc(q.sql)}</pre></div>`,
    )
    .join("");

  const focus = focusHtml(report);
  const generatedTitle = `${report.title} · InsightBI AI Local`;

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(generatedTitle)}</title>
<style>
  :root { --ink:#0f172a; --muted:#64748b; --line:#e2e8f0; --bg:#f3f6fc; --blue:#2563eb; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--ink); font-family: "Segoe UI", system-ui, -apple-system, Roboto, Helvetica, Arial, sans-serif; line-height:1.45; }
  .page { max-width: 980px; margin: 0 auto; padding: 28px 20px 36px; }
  .topbar { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:18px; padding-bottom:14px; border-bottom: 1px solid var(--line); }
  .brand { display:flex; align-items:center; gap:10px; font-weight:700; font-size:15px; }
  .brand-mark { width:28px; height:28px; border-radius:8px; background:linear-gradient(135deg,#2563eb,#0ea5e9); display:inline-flex; align-items:center; justify-content:center; color:#fff; font-size:14px; }
  .brand small { display:block; font-weight:500; font-size:11px; color:var(--muted); }
  .stamp { font-size:12px; color:var(--muted); text-align:right; }
  .eyebrow { font-size:11px; letter-spacing:.08em; text-transform:uppercase; color:var(--blue); font-weight:700; }
  h1 { margin:4px 0 6px; font-size:26px; letter-spacing:-.01em; }
  .meta { font-size:12.5px; color:var(--muted); }
  .chips { display:flex; flex-wrap:wrap; gap:6px; margin-top:10px; }
  .chip { font-size:11.5px; font-weight:600; color:#1d4ed8; background:#e0e7ff; border:1px solid #c7d2fe; border-radius:999px; padding:3px 10px; }
  .kpis { display:grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap:12px; margin:18px 0 14px; }
  .kpi { background:#fff; border:1px solid var(--line); border-top:3px solid var(--blue); border-radius:12px; padding:13px 14px; box-shadow: 0 1px 2px rgba(15,23,42,.04); }
  .kpi-label { font-size:11.5px; font-weight:600; color:var(--muted); text-transform:uppercase; letter-spacing:.03em; }
  .kpi-value { font-size:23px; font-weight:800; margin-top:4px; letter-spacing:-.01em; }
  .kpi-value.small { font-size:15.5px; line-height:1.3; }
  .kpi-sub { font-size:11.5px; color:var(--muted); margin-top:3px; }
  .card { background:#fff; border:1px solid var(--line); border-radius:14px; padding:16px 18px 14px; box-shadow: 0 1px 2px rgba(15,23,42,.04); margin-bottom:14px; }
  .grid-2 { display:grid; grid-template-columns: 1.5fr 1fr; gap:14px; }
  .grid-2 .card { margin-bottom:0; }
  h2 { font-size:14px; margin:0; letter-spacing:-.005em; }
  .sub { font-size:11.5px; color:var(--muted); margin:2px 0 12px; }
  .donut-wrap { position:relative; display:flex; justify-content:center; padding:6px 0 2px; }
  .donut-center { position:absolute; top:50%; left:50%; transform:translate(-50%,-50%); text-align:center; width:110px; }
  .donut-center span { display:block; font-size:10.5px; color:var(--muted); text-transform:uppercase; letter-spacing:.05em; }
  .donut-center strong { display:block; font-size:13px; margin-top:2px; }
  .legend { list-style:none; padding:0; margin:8px 0 0; display:flex; flex-direction:column; gap:6px; }
  .legend li { display:flex; align-items:center; gap:7px; font-size:12.5px; }
  .legend .dot { width:9px; height:9px; border-radius:50%; flex:0 0 auto; }
  .legend .lg-label { font-weight:600; }
  .legend .lg-value { margin-left:auto; font-weight:700; }
  .legend .lg-pct { color:var(--muted); width:58px; text-align:right; }
  table { width:100%; border-collapse:collapse; margin-top:10px; font-size:12.5px; }
  th { text-align:left; font-size:10.5px; text-transform:uppercase; letter-spacing:.05em; color:var(--muted); padding:8px 10px; border-bottom:1px solid var(--line); background:#f8fafc; }
  td { padding:9px 10px; border-bottom:1px solid #eef2f7; vertical-align:middle; }
  tbody tr:last-child td { border-bottom:none; }
  th.num, td.num { text-align:right; font-variant-numeric: tabular-nums; white-space:nowrap; }
  .two-col { display:grid; grid-template-columns: 240px 1fr; gap:18px; align-items:start; }
  .bar-cell { display:inline-block; width:64px; height:7px; background:#e0e7ff; border-radius:999px; vertical-align:middle; margin-right:4px; overflow:hidden; }
  .bar-fill { display:block; height:100%; background:var(--blue); border-radius:999px; }
  details.sql { background:#0f172a; color:#cbd5e1; border-radius:12px; padding:12px 16px; margin-top:18px; font-size:12px; }
  details.sql summary { cursor:pointer; font-weight:600; color:#e2e8f0; }
  .sql-block { margin-top:12px; }
  .sql-label { font-size:11px; color:#93c5fd; margin-bottom:4px; }
  details.sql pre { margin:0; padding:10px 12px; background:#0b1222; border-radius:8px; overflow-x:auto; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size:11.5px; line-height:1.5; white-space:pre-wrap; }
  footer { margin-top:16px; font-size:11.5px; color:var(--muted); text-align:center; }
  .section-gap { height: 14px; }
  @media (max-width: 820px) { .kpis { grid-template-columns: repeat(2, minmax(0,1fr)); } .grid-2, .two-col { grid-template-columns: 1fr; } }
  @media print { body { background:#fff; } .card, .kpi { box-shadow:none; } }
</style>
</head>
<body>
<div class="page">
  <div class="topbar">
    <div class="brand"><span class="brand-mark">IB</span><span>InsightBI AI Local<small>Reporte BI generado en local</small></span></div>
    <div class="stamp">Actualizado: ${esc(report.generatedAtLabel)}<br>Fuente: ${esc(report.dbPath)}</div>
  </div>

  <div class="eyebrow">Reporte BI</div>
  <h1>${esc(report.title)}</h1>
  <div class="meta">Fecha de actualización: ${esc(report.generatedAtLabel)} · ${esc(formatNumber(report.rowCountInScope))} pedidos analizados · Cifras calculadas por SQLite local.</div>
  ${chipsHtml}

  <section class="kpis">${kpisHtml}</section>

  <div class="grid-2">
    <div class="card">
      <h2>Ingresos por producto</h2>
      <p class="sub">Ingresos acumulados en el alcance consultado</p>
      ${productBars}
    </div>
    <div class="card">
      <h2>Distribución por categoría</h2>
      <p class="sub">Participación en ingresos</p>
      <div class="donut-wrap">${donutSvg(categoryItems)}<div class="donut-center"><span>Total</span><strong>${esc(formatCurrency(kpis.totalRevenue))}</strong></div></div>
      ${legendHtml(categoryItems)}
    </div>
  </div>

  <div class="section-gap"></div>

  <section class="card">
    <h2>Unidades vendidas por producto</h2>
    <p class="sub">Volumen de unidades en el alcance consultado</p>
    ${unitsBars}
  </section>

  ${focus}

  <section class="card">
    <h2>Detalle de Productos</h2>
    <p class="sub">Tabla agregada desde la tabla sales de ${esc(report.dbPath)}</p>
    ${detailTable}
  </section>

  <details class="sql">
    <summary>SQL ejecutado contra SQLite local (${report.executedSql.length} consultas de solo lectura)</summary>
    ${sqlHtml}
  </details>

  <footer>Generado por InsightBI AI Local · SQLite embebida (${esc(report.dbPath)}) · Sin Supabase ni API externa · El resumen con IA (NVIDIA NIM o reglas locales) solo redacta texto; las cifras salen de estas consultas.</footer>
</div>
</body>
</html>`;
}
