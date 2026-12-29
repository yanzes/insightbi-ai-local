// Verificación local: npm run verify
// Comprueba que las cifras del reporte coincidan con ./data/insightbi.db,
// que el validador SQL bloquee escritura y que las preguntas sugeridas
// produzcan el tipo de respuesta esperado. No forma parte de la app.

import Database from "better-sqlite3";
import path from "node:path";
import { getScope, runReport, validateReadOnlySql } from "../src/db/local-db";
import { answerQuestion } from "../src/ai/assistant";
import { buildFallbackPlan } from "../src/ai/nvidia";
import { buildReportHtml } from "../src/reports/html-exporter";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) {
    console.log(`  PASS  ${name}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ""}`);
  }
}

function approx(a: number, b: number, eps = 0.005) {
  return Math.abs(a - b) <= eps;
}

async function main() {
  const dbPath = path.join(process.cwd(), "data", "insightbi.db");
  const raw = new Database(dbPath, { readonly: true });

  console.log("1) Validador SQL de solo lectura");
  const blocked = [
    "DELETE FROM sales",
    "DROP TABLE sales",
    "UPDATE sales SET units = 0",
    "INSERT INTO sales (sale_date) VALUES ('2026-01-01')",
    "PRAGMA table_info(sales)",
    "ATTACH DATABASE 'x.db' AS x",
    "SELECT 1; DROP TABLE sales",
    "SELECT * INTO otra FROM sales",
    "ALTER TABLE sales ADD COLUMN x TEXT",
    "CREATE TABLE t (a INT)",
  ];
  for (const sql of blocked) {
    check(`rechaza: ${sql.slice(0, 42)}`, validateReadOnlySql(sql).ok === false);
  }
  check("acepta SELECT", validateReadOnlySql("SELECT product, SUM(revenue) FROM sales GROUP BY product;").ok === true);
  check(
    "acepta WITH",
    validateReadOnlySql("WITH t AS (SELECT * FROM sales) SELECT COUNT(*) FROM t").ok === true,
  );

  console.log("2) Coherencia de datos de ejemplo");
  const bad = raw
    .prepare("SELECT COUNT(*) AS n FROM sales WHERE ABS(revenue - ROUND(units * unit_price, 2)) > 0.001")
    .get() as { n: number };
  check("revenue = units * unit_price en todas las filas", bad.n === 0, `${bad.n} filas inconsistentes`);
  const scope = getScope();
  check("5 productos", scope.counts.products === 5, String(scope.counts.products));
  check("3 categorías", scope.counts.categories === 3, String(scope.counts.categories));
  check("8 clientes", scope.counts.customers === 8, String(scope.counts.customers));
  check("3 segmentos", scope.counts.segments === 3, String(scope.counts.segments));
  const names = raw.prepare("SELECT DISTINCT product FROM sales").all() as { product: string }[];
  const required = [
    'Laptop Pro 15"',
    'Monitor Ultrawide 34"',
    "Cafetera Expreso Automática",
    "Escritorio Ajustable en Altura",
    "Silla de Oficina Ejecutiva",
  ];
  check("productos esperados presentes", required.every((r) => names.some((n) => n.product === r)));

  console.log("3) KPIs, gráficos y tabla contra SQLite");
  const report = runReport({
    intent: "overview",
    filters: { dateFrom: null, dateTo: null, product: null, category: null, customer: null, segment: null },
  });
  const totals = raw
    .prepare("SELECT COUNT(*) AS orders, SUM(units) AS units, ROUND(SUM(revenue), 2) AS revenue FROM sales")
    .get() as { orders: number; units: number; revenue: number };
  check("ingresos totales = SUM(revenue)", approx(report.kpis.totalRevenue, totals.revenue), `${report.kpis.totalRevenue} vs ${totals.revenue}`);
  check("unidades vendidas = SUM(units)", report.kpis.unitsSold === totals.units, `${report.kpis.unitsSold} vs ${totals.units}`);
  check("pedidos = COUNT(*)", report.kpis.orders === totals.orders);
  check(
    "ticket promedio = ingresos / pedidos",
    approx(report.kpis.avgTicket, Math.round((totals.revenue / totals.orders) * 100) / 100, 0.011),
    `${report.kpis.avgTicket}`,
  );
  const sumProd = report.byProduct.reduce((s, r) => s + r.revenue, 0);
  const sumCat = report.byCategory.reduce((s, r) => s + r.revenue, 0);
  check("suma por producto = ingresos totales", approx(sumProd, totals.revenue, 0.02), `${sumProd}`);
  check("suma por categoría = ingresos totales", approx(sumCat, totals.revenue, 0.02), `${sumCat}`);
  check(
    "participaciones por producto suman 100 %",
    approx(report.byProduct.reduce((s, r) => s + r.share, 0), 1, 0.0001),
  );
  check("producto líder = mayor ingreso", report.kpis.topProduct?.product === report.byProduct[0].product);
  check(
    "ticket por producto = ingresos / pedidos",
    report.byProduct.every((p) => approx(p.avgTicket, Math.round((p.revenue / p.orders) * 100) / 100, 0.011)),
  );
  check("hay 12 meses con ventas", report.byMonth.length === 12, String(report.byMonth.length));
  check("suma mensual = ingresos totales", approx(report.byMonth.reduce((s, m) => s + m.revenue, 0), totals.revenue, 0.02));
  check("suma por cliente = ingresos totales", approx(report.byCustomer.reduce((s, c) => s + c.revenue, 0), totals.revenue, 0.02));
  check("suma por segmento = ingresos totales", approx(report.bySegment.reduce((s, x) => s + x.revenue, 0), totals.revenue, 0.02));
  check("todas las consultas ejecutadas son SELECT/WITH", report.executedSql.every((q) => validateReadOnlySql(q.sql).ok));

  console.log("4) Filtros combinados contra SQLite");
  const filtered = runReport({
    intent: "overview",
    filters: { dateFrom: "2026-03-01", dateTo: "2026-03-31", product: null, category: "Tecnología", customer: null, segment: null },
  });
  const expected = raw
    .prepare("SELECT ROUND(SUM(revenue), 2) AS revenue, SUM(units) AS units, COUNT(*) AS orders FROM sales WHERE category = ? AND sale_date BETWEEN ? AND ?")
    .get("Tecnología", "2026-03-01", "2026-03-31") as { revenue: number; units: number; orders: number };
  check("filtro Tecnología + marzo: ingresos", approx(filtered.kpis.totalRevenue, expected.revenue), `${filtered.kpis.totalRevenue} vs ${expected.revenue}`);
  check("filtro Tecnología + marzo: unidades", filtered.kpis.unitsSold === expected.units);
  check("filtro Tecnología + marzo: pedidos", filtered.kpis.orders === expected.orders);
  check("filtro Tecnología + marzo: solo productos de Tecnología", filtered.byProduct.every((p) => p.category === "Tecnología"));

  console.log("5) Preguntas sugeridas (modo reglas, sin NVIDIA_API_KEY)");
  const cases: { q: string; kind: "report" | "text"; intent: string }[] = [
    { q: "Muéstrame el top 5 de productos por ventas", kind: "report", intent: "top_products" },
    { q: "¿Cuál es el ticket promedio por categoría?", kind: "report", intent: "avg_ticket_category" },
    { q: "Ventas totales por mes", kind: "report", intent: "monthly_sales" },
    { q: "Clientes con mayor facturación", kind: "report", intent: "top_customers" },
    { q: "Distribución de ventas por segmento de cliente", kind: "report", intent: "segment_distribution" },
    { q: "¿Qué información tienes?", kind: "text", intent: "info" },
  ];
  for (const c of cases) {
    const res = await answerQuestion(c.q);
    const ok = res.kind === c.kind && res.intent === c.intent;
    check(`"${c.q}" -> ${c.kind}/${c.intent}`, ok, `obtuvo ${res.kind}/${res.intent}`);
    if (res.kind === "report") {
      check(`  viñetas no vacías (${res.bullets.length})`, res.bullets.length >= 3);
    }
  }

  console.log("6) Fuera de dominio y sin datos");
  const ood = await answerQuestion("¿Quién ganó el mundial de fútbol?");
  check("fuera de dominio responde texto sin dashboard", ood.kind === "text" && ood.intent === "out_of_domain");
  const noData = await answerQuestion("Ventas de 2025");
  check("año sin ventas responde texto sin dashboard", noData.kind === "text", `${noData.kind}/${noData.intent}`);
  const planFiltered = buildFallbackPlan("Ventas de Tecnología en marzo", scope);
  check(
    "reglas extraen filtros de 'Ventas de Tecnología en marzo'",
    planFiltered.intent === "overview" &&
      planFiltered.filters.category === "Tecnología" &&
      planFiltered.filters.dateFrom === "2026-03-01" &&
      planFiltered.filters.dateTo === "2026-03-31",
    JSON.stringify(planFiltered.filters),
  );
  const planProduct = buildFallbackPlan("Top productos de Muebles del segmento PYMES", scope);
  check(
    "reglas extraen categoría, segmento y top_products",
    planProduct.intent === "top_products" &&
      planProduct.filters.category === "Muebles" &&
      planProduct.filters.segment === "PYMES",
    JSON.stringify(planProduct),
  );
  const planTicket = buildFallbackPlan("ticket promedio de Tecnología", scope);
  check(
    "reglas extraen categoría en ticket promedio",
    planTicket.intent === "avg_ticket_category" && planTicket.filters.category === "Tecnología",
    JSON.stringify(planTicket),
  );

  console.log("7) Exportador HTML autocontenido");
  const html = buildReportHtml(report);
  check("incluye doctype y título", html.startsWith("<!DOCTYPE html>") && html.includes("<title>"));
  check("incluye los 4 KPIs", ["Ingresos totales", "Unidades vendidas", "Producto líder", "Ingreso / ticket promedio"].every((k) => html.includes(k)));
  check("incluye tablas y SQL", html.includes("Detalle de Productos") && html.includes("SQL ejecutado"));
  check("sin recursos externos (script/link/img remotos)", !/(src|href)=["']https?:/i.test(html) && !/<script/i.test(html));
  check("incluye SVG de gráficos", (html.match(/<svg/g) || []).length >= 3);

  raw.close();
  console.log(failures === 0 ? "\nTODO OK" : `\n${failures} verificación(es) fallaron`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
