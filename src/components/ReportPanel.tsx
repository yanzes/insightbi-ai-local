"use client";

import {
  AlertTriangle,
  Database,
  Download,
  FileText,
  Receipt,
  ShieldCheck,
  Table2,
  Trophy,
} from "lucide-react";
import type { ReportData } from "@/lib/report-types";
import { formatCurrency, formatNumber, formatPercent } from "@/lib/format";
import { buildReportHtml } from "@/reports/html-exporter";
import {
  CategoryDonut,
  CHART_COLORS,
  MonthlyRevenueChart,
  RevenueByProductChart,
  SegmentDonut,
  UnitsByProductChart,
} from "./Charts";

function downloadReportHtml(report: ReportData) {
  const html = buildReportHtml(report);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const stamp = report.generatedAt.replace(/[-:]/g, "").slice(0, 13);
  const a = document.createElement("a");
  a.href = url;
  a.download = `reporte-insightbi-${report.intent}-${stamp}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function KpiCard({
  icon,
  label,
  value,
  sub,
  accent,
  small = false,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: string;
  accent: string;
  small?: boolean;
}) {
  return (
    <div className="kpi-card">
      <div className="kpi-top">
        <span className="kpi-icon" style={{ background: `${accent}1a`, color: accent }}>
          {icon}
        </span>
        <span className="kpi-label">{label}</span>
      </div>
      <div className={`kpi-value${small ? " small" : ""}`}>{value}</div>
      <div className="kpi-sub">{sub}</div>
    </div>
  );
}

function ProductTable({ report }: { report: ReportData }) {
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th>Producto</th>
            <th>Categoría</th>
            <th className="num">Unidades</th>
            <th className="num">Ingresos</th>
            <th className="num">Ticket promedio</th>
            <th className="num">% de ingresos</th>
          </tr>
        </thead>
        <tbody>
          {report.byProduct.map((p) => (
            <tr key={p.product}>
              <td className="strong">{p.product}</td>
              <td>
                <span className="cat-badge">{p.category}</span>
              </td>
              <td className="num">{formatNumber(p.units)}</td>
              <td className="num strong">{formatCurrency(p.revenue)}</td>
              <td className="num">{formatCurrency(p.avgTicket)}</td>
              <td className="num">
                <span className="share-cell">
                  <span className="share-bar">
                    <span className="share-fill" style={{ width: `${Math.max(2, p.share * 100)}%` }} />
                  </span>
                  {formatPercent(p.share)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FocusSection({ report }: { report: ReportData }) {
  if (report.intent === "monthly_sales" && report.byMonth.length > 0) {
    return (
      <section className="card focus-card">
        <div className="card-head">
          <div>
            <h3>Ventas totales por mes</h3>
            <p>Ingresos mensuales en el alcance consultado</p>
          </div>
        </div>
        <MonthlyRevenueChart rows={report.byMonth} />
        <div className="table-wrap">
          <table className="data-table compact">
            <thead>
              <tr>
                <th>Mes</th>
                <th className="num">Pedidos</th>
                <th className="num">Unidades</th>
                <th className="num">Ingresos</th>
              </tr>
            </thead>
            <tbody>
              {report.byMonth.map((m) => (
                <tr key={m.month}>
                  <td className="strong">{m.label}</td>
                  <td className="num">{formatNumber(m.orders)}</td>
                  <td className="num">{formatNumber(m.units)}</td>
                  <td className="num strong">{formatCurrency(m.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  if (report.intent === "top_customers" && report.byCustomer.length > 0) {
    const rows = report.byCustomer.slice(0, 10);
    return (
      <section className="card focus-card">
        <div className="card-head">
          <div>
            <h3>Clientes con mayor facturación</h3>
            <p>
              Top {rows.length} de {report.byCustomer.length} clientes en el alcance
            </p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Cliente</th>
                <th>Segmento</th>
                <th className="num">Pedidos</th>
                <th className="num">Unidades</th>
                <th className="num">Ingresos</th>
                <th className="num">% de ingresos</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c, i) => (
                <tr key={c.customer}>
                  <td className="rank">{i + 1}</td>
                  <td className="strong">{c.customer}</td>
                  <td>
                    <span className="cat-badge">{c.segment}</span>
                  </td>
                  <td className="num">{formatNumber(c.orders)}</td>
                  <td className="num">{formatNumber(c.units)}</td>
                  <td className="num strong">{formatCurrency(c.revenue)}</td>
                  <td className="num">
                    <span className="share-cell">
                      <span className="share-bar">
                        <span className="share-fill" style={{ width: `${Math.max(2, c.share * 100)}%` }} />
                      </span>
                      {formatPercent(c.share)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  if (report.intent === "segment_distribution" && report.bySegment.length > 0) {
    return (
      <section className="card focus-card">
        <div className="card-head">
          <div>
            <h3>Distribución por segmento de cliente</h3>
            <p>Participación de cada segmento en los ingresos</p>
          </div>
        </div>
        <div className="focus-split">
          <div>
            <SegmentDonut rows={report.bySegment} total={report.kpis.totalRevenue} />
            <ul className="legend">
              {report.bySegment.map((s, i) => (
                <li key={s.segment}>
                  <span className="dot" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />
                  <span className="lg-label">{s.segment}</span>
                  <span className="lg-value">{formatCurrency(s.revenue)}</span>
                  <span className="lg-pct">{formatPercent(s.share)}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Segmento</th>
                  <th className="num">Pedidos</th>
                  <th className="num">Unidades</th>
                  <th className="num">Ingresos</th>
                  <th className="num">% de ingresos</th>
                </tr>
              </thead>
              <tbody>
                {report.bySegment.map((s) => (
                  <tr key={s.segment}>
                    <td className="strong">{s.segment}</td>
                    <td className="num">{formatNumber(s.orders)}</td>
                    <td className="num">{formatNumber(s.units)}</td>
                    <td className="num strong">{formatCurrency(s.revenue)}</td>
                    <td className="num">{formatPercent(s.share)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    );
  }

  if (report.intent === "avg_ticket_category" && report.byCategory.length > 0) {
    return (
      <section className="card focus-card">
        <div className="card-head">
          <div>
            <h3>Ticket promedio por categoría</h3>
            <p>Ingresos divididos entre el número de pedidos de cada categoría</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Categoría</th>
                <th className="num">Pedidos</th>
                <th className="num">Unidades</th>
                <th className="num">Ingresos</th>
                <th className="num">Ticket promedio</th>
                <th className="num">% de ingresos</th>
              </tr>
            </thead>
            <tbody>
              {report.byCategory.map((c) => (
                <tr key={c.category}>
                  <td className="strong">{c.category}</td>
                  <td className="num">{formatNumber(c.orders)}</td>
                  <td className="num">{formatNumber(c.units)}</td>
                  <td className="num">{formatCurrency(c.revenue)}</td>
                  <td className="num strong">{formatCurrency(c.avgTicket)}</td>
                  <td className="num">{formatPercent(c.share)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  return null;
}

export default function ReportPanel({ report, dbError }: { report: ReportData | null; dbError: string | null }) {
  if (!report) {
    return (
      <main className="right-panel">
        <div className="empty-state">
          {dbError ? (
            <>
              <div className="empty-icon error">
                <AlertTriangle size={30} />
              </div>
              <h2>No se pudo abrir la base local</h2>
              <p>{dbError}</p>
              <pre className="empty-code">npm run seed</pre>
            </>
          ) : (
            <>
              <div className="empty-icon">
                <FileText size={32} />
              </div>
              <h2>Los reportes aparecerán aquí</h2>
              <p>
                Haz una pregunta en el panel izquierdo para generar un reporte con KPIs, gráficos y tablas calculados
                directamente desde <code>./data/insightbi.db</code>.
              </p>
              <div className="empty-hints">
                <span>
                  <Database size={13} /> SQLite local
                </span>
                <span>
                  <ShieldCheck size={13} /> Solo consultas de lectura
                </span>
                <span>
                  <Table2 size={13} /> Exportable a HTML
                </span>
              </div>
            </>
          )}
        </div>
      </main>
    );
  }

  const { kpis, byProduct, byCategory } = report;

  return (
    <main className="right-panel">
      <div className="report-scroll">
        <header className="report-header">
          <div className="report-heading">
            <div className="eyebrow">Reporte BI</div>
            <h1>{report.title}</h1>
            <div className="report-meta">
              Actualizado: {report.generatedAtLabel} · Fuente: <code>{report.dbPath}</code> ·{" "}
              {formatNumber(report.rowCountInScope)} pedidos analizados
            </div>
            {report.filterSummary.length > 0 && (
              <div className="chips">
                {report.filterSummary.map((f) => (
                  <span className="chip" key={f}>
                    {f}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="report-actions">
            <button type="button" className="btn btn-primary" onClick={() => downloadReportHtml(report)}>
              <Download size={15} />
              Exportar HTML
            </button>
          </div>
        </header>

        <section className="kpi-grid" aria-label="Indicadores clave">
          <KpiCard
            icon={<Receipt size={17} />}
            label="Ingresos totales"
            value={formatCurrency(kpis.totalRevenue)}
            sub={`${formatNumber(kpis.orders)} pedidos en el alcance`}
            accent="#2563eb"
          />
          <KpiCard
            icon={<Table2 size={17} />}
            label="Unidades vendidas"
            value={formatNumber(kpis.unitsSold)}
            sub={`${formatNumber(kpis.unitsSold / Math.max(kpis.orders, 1))} unidades por pedido`}
            accent="#0ea5e9"
          />
          <KpiCard
            icon={<Trophy size={17} />}
            label="Producto líder"
            value={kpis.topProduct ? kpis.topProduct.product : "Sin datos"}
            sub={
              kpis.topProduct
                ? `${formatCurrency(kpis.topProduct.revenue)} · ${formatPercent(kpis.topProduct.share)} de los ingresos`
                : "Sin ventas en el alcance"
            }
            accent="#6366f1"
            small
          />
          <KpiCard
            icon={<Database size={17} />}
            label="Ingreso / ticket promedio"
            value={formatCurrency(kpis.avgTicket)}
            sub="Ingresos totales ÷ pedidos"
            accent="#10b981"
          />
        </section>

        <section className="charts-row">
          <div className="card">
            <div className="card-head">
              <div>
                <h3>Ingresos por producto</h3>
                <p>Ingresos acumulados en el alcance consultado</p>
              </div>
            </div>
            <RevenueByProductChart rows={byProduct} />
          </div>
          <div className="card">
            <div className="card-head">
              <div>
                <h3>Distribución por categoría</h3>
                <p>Participación en ingresos</p>
              </div>
            </div>
            <CategoryDonut rows={byCategory} total={kpis.totalRevenue} />
            <ul className="legend">
              {byCategory.map((c, i) => (
                <li key={c.category}>
                  <span className="dot" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />
                  <span className="lg-label">{c.category}</span>
                  <span className="lg-value">{formatCurrency(c.revenue)}</span>
                  <span className="lg-pct">{formatPercent(c.share)}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <h3>Unidades vendidas por producto</h3>
              <p>Volumen de unidades en el alcance consultado</p>
            </div>
          </div>
          <UnitsByProductChart rows={byProduct} />
        </section>

        <FocusSection report={report} />

        <section className="card">
          <div className="card-head">
            <div>
              <h3>Detalle de Productos</h3>
              <p>
                Agregado desde la tabla <code>sales</code> de {report.dbPath}
              </p>
            </div>
            <span className="card-tag">
              <ShieldCheck size={13} /> Verificado contra SQLite
            </span>
          </div>
          <ProductTable report={report} />
        </section>

        <p className="report-foot">
          Cifras calculadas por SQLite local ({report.dbPath}). El modelo de IA solo traduce la pregunta a un plan de
          consulta y redacta la síntesis; nunca calcula números ni inventa un dashboard.
        </p>
      </div>
    </main>
  );
}
