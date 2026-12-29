// Acceso a la base SQLite local embebida en el repositorio (./data/insightbi.db).
// Se usa SOLO del lado servidor (Server Components / Server Actions).
// No hay Supabase, ni API REST, ni endpoints propios: todo se resuelve aquí.

import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import {
  INTENT_TITLES,
  type CategoryRow,
  type CustomerRow,
  type ExecutedSql,
  type KpiData,
  type MonthRow,
  type PlanFilters,
  type ProductRow,
  type ReportData,
  type ReportIntent,
  type ScopeInfo,
  type SegmentRow,
} from "../lib/report-types";
import { formatDateTime, formatMonthLabel, formatShortDate } from "../lib/format";

export const DB_RELATIVE_PATH = "./data/insightbi.db";
export const DB_ABSOLUTE_PATH = path.join(process.cwd(), "data", "insightbi.db");

type DbGlobal = typeof globalThis & { __insightbiDb?: Database.Database; __insightbiDbPath?: string };

function getDb(): Database.Database {
  const g = globalThis as DbGlobal;
  const currentPath = DB_ABSOLUTE_PATH;
  if (g.__insightbiDb && g.__insightbiDbPath === currentPath) {
    return g.__insightbiDb;
  }
  if (!fs.existsSync(currentPath)) {
    throw new Error("No se encontró ./data/insightbi.db. Ejecuta `npm run seed` en la raíz del proyecto.");
  }
  // Conexión de solo lectura: aunque una consulta escapara la validación, SQLite no permitiría escribir.
  const db = new Database(currentPath, { readonly: true, fileMustExist: true });
  db.pragma("query_only = ON");
  g.__insightbiDb = db;
  g.__insightbiDbPath = currentPath;
  return db;
}

// ---------------------------------------------------------------------------
// Validación SQL de solo lectura
// ---------------------------------------------------------------------------

const FORBIDDEN_KEYWORDS =
  /\b(insert|update|delete|drop|alter|attach|detach|pragma|vacuum|reindex|create|replace|trigger|begin|commit|rollback|savepoint|release|load_extension|into|grant|revoke)\b/i;

export type SqlValidation = { ok: true; sql: string } | { ok: false; reason: string };

/**
 * Valida que una consulta sea una única sentencia SELECT/WITH de solo lectura.
 * Devuelve la consulta normalizada (sin comentarios ni ";" final) o el motivo del rechazo.
 */
export function validateReadOnlySql(sql: string): SqlValidation {
  if (typeof sql !== "string" || !sql.trim()) {
    return { ok: false, reason: "La consulta está vacía." };
  }
  let cleaned = sql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ")
    .trim();
  cleaned = cleaned.replace(/;+\s*$/, "").trim();

  if (!cleaned) {
    return { ok: false, reason: "La consulta está vacía." };
  }
  if (cleaned.includes(";")) {
    return { ok: false, reason: "Solo se permite una sentencia SQL." };
  }
  if (!/^(select|with)\b/i.test(cleaned)) {
    return { ok: false, reason: "Solo se permiten consultas SELECT o WITH." };
  }
  const forbidden = cleaned.match(FORBIDDEN_KEYWORDS);
  if (forbidden) {
    return { ok: false, reason: `Palabra clave no permitida: ${forbidden[1].toUpperCase()}.` };
  }
  return { ok: true, sql: cleaned };
}

/** Ejecuta una consulta de solo lectura validada, con parámetros nombrados. */
export function runReadOnlyQuery<T>(sql: string, params: Record<string, string | number> = {}): T[] {
  const validation = validateReadOnlySql(sql);
  if (!validation.ok) {
    throw new Error(`Consulta rechazada: ${validation.reason}`);
  }
  return getDb().prepare(validation.sql).all(params) as T[];
}

// ---------------------------------------------------------------------------
// Alcance de los datos
// ---------------------------------------------------------------------------

function distinct(column: "product" | "category" | "customer" | "segment"): string[] {
  // El nombre de columna es una constante interna, no entrada del usuario.
  const rows = getDb().prepare(`SELECT DISTINCT ${column} AS value FROM sales ORDER BY value ASC`).all() as { value: string }[];
  return rows.map((r) => r.value);
}

export function getScope(): ScopeInfo {
  const db = getDb();
  const stats = db
    .prepare("SELECT COUNT(*) AS rowCount, MIN(sale_date) AS dateFrom, MAX(sale_date) AS dateTo FROM sales")
    .get() as { rowCount: number; dateFrom: string | null; dateTo: string | null };
  const products = distinct("product");
  const categories = distinct("category");
  const customers = distinct("customer");
  const segments = distinct("segment");
  return {
    rowCount: stats.rowCount,
    dateFrom: stats.dateFrom,
    dateTo: stats.dateTo,
    products,
    categories,
    customers,
    segments,
    counts: {
      products: products.length,
      categories: categories.length,
      customers: customers.length,
      segments: segments.length,
    },
  };
}

// ---------------------------------------------------------------------------
// Construcción de filtros y ejecución del reporte
// ---------------------------------------------------------------------------

type Where = { clause: string; params: Record<string, string> };

function buildWhere(filters: PlanFilters): Where {
  const parts: string[] = [];
  const params: Record<string, string> = {};
  if (filters.dateFrom) {
    parts.push("sale_date >= @dateFrom");
    params.dateFrom = filters.dateFrom;
  }
  if (filters.dateTo) {
    parts.push("sale_date <= @dateTo");
    params.dateTo = filters.dateTo;
  }
  if (filters.product) {
    parts.push("product = @product");
    params.product = filters.product;
  }
  if (filters.category) {
    parts.push("category = @category");
    params.category = filters.category;
  }
  if (filters.customer) {
    parts.push("customer = @customer");
    params.customer = filters.customer;
  }
  if (filters.segment) {
    parts.push("segment = @segment");
    params.segment = filters.segment;
  }
  return { clause: parts.length ? `WHERE ${parts.join(" AND ")}` : "", params };
}

function describeFilters(filters: PlanFilters): string[] {
  const parts: string[] = [];
  if (filters.dateFrom || filters.dateTo) {
    const from = filters.dateFrom ? formatShortDate(filters.dateFrom) : "inicio";
    const to = filters.dateTo ? formatShortDate(filters.dateTo) : "hoy";
    parts.push(`Periodo: ${from} – ${to}`);
  }
  if (filters.product) parts.push(`Producto: ${filters.product}`);
  if (filters.category) parts.push(`Categoría: ${filters.category}`);
  if (filters.customer) parts.push(`Cliente: ${filters.customer}`);
  if (filters.segment) parts.push(`Segmento: ${filters.segment}`);
  return parts;
}

type KpiSqlRow = { orders: number; units_sold: number; total_revenue: number; avg_ticket: number };
type ProductSqlRow = {
  product: string;
  category: string;
  orders: number;
  units: number;
  revenue: number;
  avg_ticket: number;
};
type CategorySqlRow = { category: string; orders: number; units: number; revenue: number; avg_ticket: number };
type MonthSqlRow = { month: string; orders: number; units: number; revenue: number };
type CustomerSqlRow = { customer: string; segment: string; orders: number; units: number; revenue: number };
type SegmentSqlRow = { segment: string; orders: number; units: number; revenue: number };

/**
 * Ejecuta todas las consultas agregadas del reporte contra SQLite local.
 * Las cifras de KPIs, gráficos y tablas salen únicamente de estas consultas.
 */
export function runReport(plan: { intent: ReportIntent; filters: PlanFilters }): ReportData {
  const { clause: where, params } = buildWhere(plan.filters);
  const executedSql: ExecutedSql[] = [];

  const countSql = `SELECT COUNT(*) AS rowCount FROM sales ${where}`.trim();
  executedSql.push({ label: "Conteo de pedidos en el alcance", sql: countSql, params });
  const rowCountInScope = runReadOnlyQuery<{ rowCount: number }>(countSql, params)[0]?.rowCount ?? 0;

  const kpiSql = [
    "SELECT",
    "  COUNT(*) AS orders,",
    "  COALESCE(SUM(units), 0) AS units_sold,",
    "  ROUND(COALESCE(SUM(revenue), 0), 2) AS total_revenue,",
    "  ROUND(COALESCE(SUM(revenue), 0) / NULLIF(COUNT(*), 0), 2) AS avg_ticket",
    "FROM sales",
    where,
  ]
    .filter(Boolean)
    .join("\n");
  executedSql.push({ label: "KPIs generales", sql: kpiSql, params });
  const kpiRow = runReadOnlyQuery<KpiSqlRow>(kpiSql, params)[0] ?? {
    orders: 0,
    units_sold: 0,
    total_revenue: 0,
    avg_ticket: 0,
  };

  const productSql = [
    "SELECT",
    "  product,",
    "  category,",
    "  COUNT(*) AS orders,",
    "  SUM(units) AS units,",
    "  ROUND(SUM(revenue), 2) AS revenue,",
    "  ROUND(SUM(revenue) / COUNT(*), 2) AS avg_ticket",
    "FROM sales",
    where,
    "GROUP BY product, category",
    "ORDER BY revenue DESC",
  ]
    .filter(Boolean)
    .join("\n");
  executedSql.push({ label: "Ingresos, unidades y ticket promedio por producto", sql: productSql, params });
  const productRows = runReadOnlyQuery<ProductSqlRow>(productSql, params);

  const categorySql = [
    "SELECT",
    "  category,",
    "  COUNT(*) AS orders,",
    "  SUM(units) AS units,",
    "  ROUND(SUM(revenue), 2) AS revenue,",
    "  ROUND(SUM(revenue) / COUNT(*), 2) AS avg_ticket",
    "FROM sales",
    where,
    "GROUP BY category",
    "ORDER BY revenue DESC",
  ]
    .filter(Boolean)
    .join("\n");
  executedSql.push({ label: "Ingresos y ticket promedio por categoría", sql: categorySql, params });
  const categoryRows = runReadOnlyQuery<CategorySqlRow>(categorySql, params);

  const monthSql = [
    "SELECT",
    "  substr(sale_date, 1, 7) AS month,",
    "  COUNT(*) AS orders,",
    "  SUM(units) AS units,",
    "  ROUND(SUM(revenue), 2) AS revenue",
    "FROM sales",
    where,
    "GROUP BY substr(sale_date, 1, 7)",
    "ORDER BY month ASC",
  ]
    .filter(Boolean)
    .join("\n");
  executedSql.push({ label: "Ventas por mes", sql: monthSql, params });
  const monthRows = runReadOnlyQuery<MonthSqlRow>(monthSql, params);

  const customerSql = [
    "SELECT",
    "  customer,",
    "  segment,",
    "  COUNT(*) AS orders,",
    "  SUM(units) AS units,",
    "  ROUND(SUM(revenue), 2) AS revenue",
    "FROM sales",
    where,
    "GROUP BY customer, segment",
    "ORDER BY revenue DESC",
  ]
    .filter(Boolean)
    .join("\n");
  executedSql.push({ label: "Facturación por cliente", sql: customerSql, params });
  const customerRows = runReadOnlyQuery<CustomerSqlRow>(customerSql, params);

  const segmentSql = [
    "SELECT",
    "  segment,",
    "  COUNT(*) AS orders,",
    "  SUM(units) AS units,",
    "  ROUND(SUM(revenue), 2) AS revenue",
    "FROM sales",
    where,
    "GROUP BY segment",
    "ORDER BY revenue DESC",
  ]
    .filter(Boolean)
    .join("\n");
  executedSql.push({ label: "Ventas por segmento", sql: segmentSql, params });
  const segmentRows = runReadOnlyQuery<SegmentSqlRow>(segmentSql, params);

  const totalRevenue = kpiRow.total_revenue ?? 0;
  const share = (revenue: number) => (totalRevenue > 0 ? revenue / totalRevenue : 0);

  const byProduct: ProductRow[] = productRows.map((r) => ({
    product: r.product,
    category: r.category,
    units: r.units,
    revenue: r.revenue,
    orders: r.orders,
    avgTicket: r.avg_ticket,
    share: share(r.revenue),
  }));

  const byCategory: CategoryRow[] = categoryRows.map((r) => ({
    category: r.category,
    units: r.units,
    revenue: r.revenue,
    orders: r.orders,
    avgTicket: r.avg_ticket,
    share: share(r.revenue),
  }));

  const byMonth: MonthRow[] = monthRows.map((r) => ({
    month: r.month,
    label: formatMonthLabel(r.month),
    units: r.units,
    revenue: r.revenue,
    orders: r.orders,
  }));

  const byCustomer: CustomerRow[] = customerRows.map((r) => ({
    customer: r.customer,
    segment: r.segment,
    units: r.units,
    revenue: r.revenue,
    orders: r.orders,
    share: share(r.revenue),
  }));

  const bySegment: SegmentRow[] = segmentRows.map((r) => ({
    segment: r.segment,
    units: r.units,
    revenue: r.revenue,
    orders: r.orders,
    share: share(r.revenue),
  }));

  const top = byProduct[0];
  const kpis: KpiData = {
    totalRevenue,
    unitsSold: kpiRow.units_sold ?? 0,
    orders: kpiRow.orders ?? 0,
    avgTicket: kpiRow.avg_ticket ?? 0,
    topProduct: top ? { product: top.product, revenue: top.revenue, share: top.share } : null,
  };

  const generatedAt = new Date().toISOString();

  return {
    intent: plan.intent,
    title: INTENT_TITLES[plan.intent],
    generatedAt,
    generatedAtLabel: formatDateTime(generatedAt),
    dbPath: DB_RELATIVE_PATH,
    filters: plan.filters,
    filterSummary: describeFilters(plan.filters),
    rowCountInScope,
    kpis,
    byProduct,
    byCategory,
    byMonth,
    byCustomer,
    bySegment,
    executedSql,
  };
}
