// Cliente NVIDIA NIM (API compatible con OpenAI) + planificador determinista de respaldo.
// NVIDIA solo hace dos cosas:
//   1. Traducir la pregunta a un plan de consulta validado (intención + filtros + SELECT de solo lectura).
//   2. Redactar las viñetas de síntesis a partir de cifras ya calculadas por SQLite.
// Ninguna cifra del reporte se calcula con el modelo.

import { getScope, validateReadOnlySql } from "../db/local-db";
import {
  REPORT_INTENTS,
  type AiSource,
  type AiStatus,
  type PlanFilters,
  type PlanIntent,
  type QueryPlan,
  type ReportData,
  type ReportIntent,
  type ScopeInfo,
} from "../lib/report-types";
import { formatCurrency, formatNumber, formatPercent, formatShortDate } from "../lib/format";

const DEFAULT_MODEL = "qwen/qwen4-35b-a3b";
const DEFAULT_BASE_URL = "https://integrate.api.nvidia.com/v1";

export const DEFAULT_OUT_OF_DOMAIN_MESSAGE =
  "Solo puedo responder preguntas sobre los datos de ventas locales de ./data/insightbi.db (productos, categorías, clientes, segmentos, meses, unidades, ticket promedio e ingresos). Prueba con: «Muéstrame el top 5 de productos por ventas», «Ventas totales por mes» o «¿Qué información tienes?».";

export function isNvidiaConfigured(): boolean {
  return Boolean(process.env.NVIDIA_API_KEY?.trim());
}

function getModel(): string {
  return process.env.NVIDIA_MODEL?.trim() || DEFAULT_MODEL;
}

function getBaseUrl(): string {
  return (process.env.NVIDIA_BASE_URL?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, "");
}

export function getAiStatus(): AiStatus {
  const configured = isNvidiaConfigured();
  const model = getModel();
  return {
    configured,
    model,
    providerLabel: configured ? `NVIDIA NIM · ${model}` : "NVIDIA NIM · modo reglas local",
  };
}

// ---------------------------------------------------------------------------
// Utilidades de texto
// ---------------------------------------------------------------------------

export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function shortError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.replace(/\s+/g, " ").slice(0, 160);
}

function emptyFilters(): PlanFilters {
  return { dateFrom: null, dateTo: null, product: null, category: null, customer: null, segment: null };
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function matchKnown(rawValue: unknown, options: string[]): string | null {
  if (typeof rawValue !== "string") return null;
  const v = normalizeText(rawValue);
  if (!v) return null;
  const exact = options.find((o) => normalizeText(o) === v);
  if (exact) return exact;
  if (v.length < 3) return null;
  const partial = options.filter((o) => {
    const n = normalizeText(o);
    return n.includes(v) || v.includes(n);
  });
  return partial.length === 1 ? partial[0] : null;
}

function sanitizeFilters(rawFilters: Record<string, unknown>, scope: ScopeInfo): PlanFilters {
  const filters = emptyFilters();
  if (isIsoDate(rawFilters.dateFrom)) filters.dateFrom = rawFilters.dateFrom;
  if (isIsoDate(rawFilters.dateTo)) filters.dateTo = rawFilters.dateTo;
  if (filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo) {
    const tmp = filters.dateFrom;
    filters.dateFrom = filters.dateTo;
    filters.dateTo = tmp;
  }
  filters.product = matchKnown(rawFilters.product, scope.products);
  filters.category = matchKnown(rawFilters.category, scope.categories);
  filters.customer = matchKnown(rawFilters.customer, scope.customers);
  filters.segment = matchKnown(rawFilters.segment, scope.segments);
  return filters;
}

function sanitizePlan(raw: Record<string, unknown>, scope: ScopeInfo): QueryPlan {
  const rawIntent = typeof raw.intent === "string" ? raw.intent.trim().toLowerCase() : "";
  let intent: PlanIntent;
  if (rawIntent === "info" || rawIntent === "out_of_domain") {
    intent = rawIntent;
  } else if ((REPORT_INTENTS as string[]).includes(rawIntent)) {
    intent = rawIntent as ReportIntent;
  } else {
    intent = "out_of_domain";
  }

  const rawFilters =
    raw.filters && typeof raw.filters === "object" && !Array.isArray(raw.filters)
      ? (raw.filters as Record<string, unknown>)
      : {};

  let sql: string | null = null;
  if (typeof raw.sql === "string" && raw.sql.trim()) {
    // La consulta del modelo se valida; si no es SELECT/WITH de solo lectura se descarta.
    // Las cifras del reporte siempre salen de las consultas canónicas de src/db/local-db.ts.
    const validation = validateReadOnlySql(raw.sql);
    if (validation.ok) sql = validation.sql;
  }

  const message =
    typeof raw.message === "string" && raw.message.trim() ? raw.message.trim().slice(0, 700) : null;

  return { intent, filters: sanitizeFilters(rawFilters, scope), sql, message };
}

// ---------------------------------------------------------------------------
// Planificador determinista (respaldo sin clave o si NVIDIA falla)
// ---------------------------------------------------------------------------

const PRODUCT_HINTS: { product: string; pattern: RegExp }[] = [
  { product: 'Laptop Pro 15"', pattern: /laptop|portatil|computador/ },
  { product: 'Monitor Ultrawide 34"', pattern: /monitor|ultrawide/ },
  { product: "Cafetera Expreso Automática", pattern: /cafetera|expreso/ },
  { product: "Escritorio Ajustable en Altura", pattern: /escritorio/ },
  { product: "Silla de Oficina Ejecutiva", pattern: /silla/ },
];

const MONTHS: Record<string, number> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
};

const QUARTERS: { pattern: RegExp; startMonth: number }[] = [
  { pattern: /\b(primer|1er|1|t1|q1)\s*trimestre\b|\b(t1|q1)\b/, startMonth: 1 },
  { pattern: /\b(segundo|2do|2|t2|q2)\s*trimestre\b|\b(t2|q2)\b/, startMonth: 4 },
  { pattern: /\b(tercer|3er|3|t3|q3)\s*trimestre\b|\b(t3|q3)\b/, startMonth: 7 },
  { pattern: /\b(cuarto|4to|4|t4|q4)\s*trimestre\b|\b(t4|q4)\b/, startMonth: 10 },
];

function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function extractDateRange(t: string, scope: ScopeInfo): { dateFrom: string | null; dateTo: string | null } {
  const dataYear = scope.dateFrom ? Number(scope.dateFrom.slice(0, 4)) : new Date().getFullYear();

  // Trimestres: "primer trimestre", "T1", "Q2"...
  for (const q of QUARTERS) {
    if (q.pattern.test(t)) {
      const yearMatch = t.match(/\b(20\d{2})\b/);
      const year = yearMatch ? Number(yearMatch[1]) : dataYear;
      const startMonth = q.startMonth;
      const endMonth = startMonth + 2;
      return {
        dateFrom: `${year}-${pad2(startMonth)}-01`,
        dateTo: `${year}-${pad2(endMonth)}-${pad2(lastDayOfMonth(year, endMonth))}`,
      };
    }
  }

  // Mes por nombre: "marzo", "enero 2026", "marzo de 2026".
  for (const [name, month] of Object.entries(MONTHS)) {
    const re = new RegExp(`\\b${name}\\b(?:\\s+de)?\\s*(?:(20\\d{2}))?`);
    const m = t.match(re);
    if (m) {
      const year = m[1] ? Number(m[1]) : dataYear;
      return {
        dateFrom: `${year}-${pad2(month)}-01`,
        dateTo: `${year}-${pad2(month)}-${pad2(lastDayOfMonth(year, month))}`,
      };
    }
  }

  // Año suelto: "ventas de 2025".
  const yearMatch = t.match(/\b(20\d{2})\b/);
  if (yearMatch) {
    const year = Number(yearMatch[1]);
    return { dateFrom: `${year}-01-01`, dateTo: `${year}-12-31` };
  }

  return { dateFrom: null, dateTo: null };
}

function extractFilters(t: string, scope: ScopeInfo): PlanFilters {
  const filters = emptyFilters();

  // Producto (por nombre completo o pista).
  for (const p of scope.products) {
    if (t.includes(normalizeText(p))) {
      filters.product = p;
      break;
    }
  }
  if (!filters.product) {
    const hint = PRODUCT_HINTS.find((h) => scope.products.includes(h.product) && h.pattern.test(t));
    if (hint) filters.product = hint.product;
  }

  // Categoría.
  for (const category of scope.categories) {
    const stem = normalizeText(category).slice(0, 6);
    if (stem.length >= 4 && t.includes(stem)) {
      filters.category = category;
      break;
    }
  }

  // Segmento.
  for (const segment of scope.segments) {
    const n = normalizeText(segment);
    let pattern: RegExp | null = null;
    if (n.includes("empresarial")) pattern = /\bempresarial(es)?\b|\bcorporativ[oa]s?\b|\bgrandes empresas\b/;
    else if (n.includes("pyme")) pattern = /\bpymes?\b|\bpequenas y medianas\b/;
    else if (n.includes("consumidor")) pattern = /\bconsumidor(es)?\b|\bconsumidor final\b|\bminoristas?\b|\bpersonas\b/;
    if (pattern && pattern.test(t)) {
      filters.segment = segment;
      break;
    }
  }

  // Cliente (nombre completo o una palabra distintiva).
  for (const customer of scope.customers) {
    if (t.includes(normalizeText(customer))) {
      filters.customer = customer;
      break;
    }
  }
  if (!filters.customer) {
    const stop = new Set(["empresa", "startup", "distribuidora", "solutions", "final", "group", "corp"]);
    outer: for (const customer of scope.customers) {
      const tokens = normalizeText(customer)
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !stop.has(w));
      for (const tok of tokens) {
        if (new RegExp(`\\b${tok}\\b`).test(t)) {
          filters.customer = customer;
          break outer;
        }
      }
    }
  }

  const range = extractDateRange(t, scope);
  filters.dateFrom = range.dateFrom;
  filters.dateTo = range.dateTo;

  return filters;
}

/**
 * Planificador local por reglas (español). Se usa cuando no hay NVIDIA_API_KEY
 * o cuando NVIDIA NIM no responde. Produce el mismo tipo de plan validado.
 */
export function buildFallbackPlan(question: string, scope: ScopeInfo): QueryPlan {
  const t = normalizeText(question);

  if (
    /\b(que informacion|que datos|que puedes hacer|que sabes|ayuda|como funciona|que incluye|que tengo|que columnas|que contiene|que base|que tablas|que productos manejo|que productos tienes)\b/.test(
      t,
    )
  ) {
    return { intent: "info", filters: emptyFilters(), sql: null, message: null };
  }

  const inDomain =
    /\b(venta|ventas|ingreso|ingresos|factur\w*|producto|productos|categoria|categorias|cliente|clientes|segmento|segmentos|ticket|unidad|unidades|mes|meses|mensual|trimestre|dashboard|reporte|kpi|promedio|distribucion|pedido|pedidos|monto|top|ranking|evolucion|tendencia|vendid\w*)\b/.test(
      t,
    );
  if (!inDomain) {
    return { intent: "out_of_domain", filters: emptyFilters(), sql: null, message: DEFAULT_OUT_OF_DOMAIN_MESSAGE };
  }

  const filters = extractFilters(t, scope);

  // La intención depende de la dimensión que se pregunta, no de la palabra usada como filtro:
  // "top productos del segmento PYMES" es un ranking de productos, no una distribución por segmento.
  const asksMonthly =
    /\b(por mes|por meses|mensual|mes a mes|evolucion|tendencia|cada mes|meses)\b/.test(t) && !/\bultimo mes\b/.test(t);
  const asksCustomerRanking =
    /\bclientes?\b/.test(t) && /\b(mayor|top|ranking|mejores|factur\w*|por cliente|compran|gastan)\b/.test(t);
  const asksProductRanking =
    /\bproductos?\b/.test(t) && /\b(top|ranking|mas vendidos?|mejores|por ventas|por ingresos|lider|lideres)\b/.test(t);
  const asksSegmentDimension = /\b(por segmento|segmento de cliente|distribucion\w*\b.*\bsegmento|participacion\w*\b.*\bsegmento)\b/.test(t);
  const asksTicket = /\b(ticket|promedio)\b/.test(t);
  const asksUnits = /\bunidades\b/.test(t);

  let intent: ReportIntent;
  if (asksMonthly) {
    intent = "monthly_sales";
  } else if (asksCustomerRanking) {
    intent = "top_customers";
  } else if (asksProductRanking) {
    intent = "top_products";
  } else if (asksSegmentDimension) {
    intent = "segment_distribution";
  } else if (asksTicket && (/\bcategoria\w*\b/.test(t) || filters.category)) {
    intent = "avg_ticket_category";
  } else if (asksUnits) {
    intent = "product_units";
  } else {
    intent = "overview";
  }

  return { intent, filters, sql: null, message: null };
}

// ---------------------------------------------------------------------------
// Llamada a NVIDIA NIM
// ---------------------------------------------------------------------------

type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

async function callNvidia(messages: ChatMessage[], options: { temperature: number; maxTokens: number }): Promise<string> {
  const apiKey = process.env.NVIDIA_API_KEY?.trim();
  if (!apiKey) throw new Error("NVIDIA_API_KEY no configurada");

  const res = await fetch(`${getBaseUrl()}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      model: getModel(),
      messages,
      temperature: options.temperature,
      top_p: 0.9,
      max_tokens: options.maxTokens,
      stream: false,
    }),
    signal: AbortSignal.timeout(30000),
    cache: "no-store",
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`NVIDIA NIM respondió HTTP ${res.status}: ${body.replace(/\s+/g, " ").slice(0, 140)}`);
  }

  const data = (await res.json()) as { choices?: { message?: { content?: unknown } }[] };
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("NVIDIA NIM devolvió una respuesta vacía");
  }
  return content;
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function buildPlanPrompt(scope: ScopeInfo): string {
  const period =
    scope.dateFrom && scope.dateTo ? `${scope.dateFrom} a ${scope.dateTo}` : "sin fechas registradas";
  return [
    "Eres el planificador de consultas de InsightBI AI Local, una app de BI sobre ventas.",
    "Tu única tarea es traducir la pregunta del usuario a un plan de consulta JSON.",
    "",
    "Base SQLite local: ./data/insightbi.db, tabla sales con columnas:",
    "id INTEGER, sale_date TEXT (YYYY-MM-DD), product TEXT, category TEXT, customer TEXT, segment TEXT, units INTEGER, unit_price REAL, revenue REAL.",
    "Cada fila es un pedido. revenue = units * unit_price.",
    "",
    "Catálogo real (copia estos valores EXACTAMENTE, con mayúsculas y tildes; usa null si el usuario no lo menciona):",
    `- Periodo disponible: ${period}`,
    `- Productos: ${scope.products.join(" | ")}`,
    `- Categorías: ${scope.categories.join(" | ")}`,
    `- Segmentos: ${scope.segments.join(" | ")}`,
    `- Clientes: ${scope.customers.join(" | ")}`,
    "",
    "Responde SOLO con un objeto JSON válido, sin texto extra ni markdown, con esta forma:",
    '{"intent": "<intención>", "filters": {"dateFrom": null, "dateTo": null, "product": null, "category": null, "customer": null, "segment": null}, "sql": "<SELECT ...>", "message": null}',
    "",
    "Intenciones permitidas:",
    "- overview: resumen general de ventas o pregunta amplia de ventas/ingresos.",
    "- top_products: ranking de productos por ingresos o ventas.",
    "- avg_ticket_category: ticket promedio o ingreso promedio por categoría.",
    "- monthly_sales: ventas o ingresos por mes / evolución mensual.",
    "- top_customers: clientes con mayor facturación.",
    "- segment_distribution: distribución o participación por segmento de cliente.",
    "- product_units: unidades vendidas por producto.",
    "- info: el usuario pregunta qué información o datos tienes disponibles.",
    "- out_of_domain: la pregunta NO trata sobre las ventas de la tabla sales (clima, deportes, cultura general, programación, opiniones, consejos, personas famosas, etc.). Ante cualquier duda, usa out_of_domain. En ese caso message debe ser null.",
    "Clasifica como out_of_domain todo lo que no se pueda responder con las columnas de sales. No respondas preguntas generales ni des información externa.",
    "",
    "Filtros:",
    "- dateFrom y dateTo en formato YYYY-MM-DD. Si el usuario dice un mes o trimestre, calcula el primer y último día.",
    "- product, category, customer y segment solo pueden ser valores del catálogo o null.",
    "",
    "Campo sql: escribe una única consulta SELECT de solo lectura sobre sales que respondería la pregunta (sin PRAGMA, sin escribir en la base, sin punto y coma). Para info u out_of_domain usa null.",
    "",
    "No inventes cifras ni respondas con números: el cálculo lo hace la base de datos.",
  ].join("\n");
}

// ---------------------------------------------------------------------------
// API pública
// ---------------------------------------------------------------------------

export type PlanResult = { plan: QueryPlan; source: AiSource; note: string | null };

export async function planQuestion(question: string): Promise<PlanResult> {
  const scope = getScope();
  const fallback = (note: string | null = null): PlanResult => ({
    plan: buildFallbackPlan(question, scope),
    source: "rules",
    note,
  });

  if (!isNvidiaConfigured()) return fallback();

  try {
    const content = await callNvidia(
      [
        { role: "system", content: buildPlanPrompt(scope) },
        { role: "user", content: `Pregunta del usuario: ${question}` },
      ],
      { temperature: 0.1, maxTokens: 1500 },
    );
    const raw = extractJsonObject(content);
    if (!raw) throw new Error("NVIDIA NIM no devolvió un JSON válido");
    const plan = sanitizePlan(raw, scope);
    // El rechazo fuera de dominio siempre usa el mensaje fijo de la app: el modelo no agrega información.
    if (plan.intent === "out_of_domain") plan.message = DEFAULT_OUT_OF_DOMAIN_MESSAGE;
    return { plan, source: "nvidia", note: null };
  } catch (err) {
    return fallback(`NVIDIA NIM no respondió (${shortError(err)}). Usé el planificador local de reglas.`);
  }
}

// ---------------------------------------------------------------------------
// Resumen ejecutivo (viñetas)
// ---------------------------------------------------------------------------

export function buildFallbackBullets(report: ReportData): string[] {
  const { kpis, byProduct, byCategory, byMonth, byCustomer, bySegment } = report;
  const bullets: string[] = [];

  bullets.push(
    `Se registraron ${formatCurrency(kpis.totalRevenue)} en ingresos con ${formatNumber(kpis.unitsSold)} unidades en ${formatNumber(kpis.orders)} pedidos.`,
  );

  if (kpis.topProduct) {
    bullets.push(
      `«${kpis.topProduct.product}» es el producto líder con ${formatCurrency(kpis.topProduct.revenue)} (${formatPercent(kpis.topProduct.share)} de los ingresos).`,
    );
  }

  const topCategory = byCategory[0];
  if (topCategory && byCategory.length > 1) {
    bullets.push(
      `La categoría ${topCategory.category} concentra el ${formatPercent(topCategory.share)} de los ingresos (${formatCurrency(topCategory.revenue)}).`,
    );
  }

  if (report.intent === "monthly_sales" && byMonth.length > 0) {
    const best = byMonth.reduce((a, b) => (b.revenue > a.revenue ? b : a));
    bullets.push(`El mejor mes fue ${best.label} con ${formatCurrency(best.revenue)} en ${formatNumber(best.orders)} pedidos.`);
  } else if (report.intent === "top_customers" && byCustomer.length > 0) {
    const top = byCustomer[0];
    bullets.push(
      `${top.customer} (${top.segment}) lidera la facturación con ${formatCurrency(top.revenue)}, el ${formatPercent(top.share)} del total.`,
    );
  } else if (report.intent === "segment_distribution" && bySegment.length > 0) {
    const top = bySegment[0];
    bullets.push(`El segmento ${top.segment} aporta el ${formatPercent(top.share)} de los ingresos (${formatCurrency(top.revenue)}).`);
  } else if (report.intent === "avg_ticket_category" && byCategory.length > 0) {
    const best = byCategory.reduce((a, b) => (b.avgTicket > a.avgTicket ? b : a));
    const lowest = byCategory.reduce((a, b) => (b.avgTicket < a.avgTicket ? b : a));
    bullets.push(
      `El ticket promedio más alto está en ${best.category} (${formatCurrency(best.avgTicket)} por pedido) y el más bajo en ${lowest.category} (${formatCurrency(lowest.avgTicket)}).`,
    );
  } else if (report.intent === "product_units" && byProduct.length > 0) {
    const best = byProduct.reduce((a, b) => (b.units > a.units ? b : a));
    bullets.push(`«${best.product}» es el más vendido en volumen: ${formatNumber(best.units)} unidades.`);
  } else {
    bullets.push(`El ticket promedio es ${formatCurrency(kpis.avgTicket)} por pedido.`);
  }

  if (bullets.length < 4 && report.rowCountInScope > 0 && report.intent === "overview") {
    const topCustomer = byCustomer[0];
    if (topCustomer) {
      bullets.push(`El cliente con mayor facturación es ${topCustomer.customer} con ${formatCurrency(topCustomer.revenue)}.`);
    }
  }

  return bullets.slice(0, 4);
}

function buildSummaryPayload(question: string, report: ReportData) {
  const { kpis } = report;
  return {
    pregunta: question,
    titulo: report.title,
    filtros: report.filterSummary.length ? report.filterSummary : ["Sin filtros: todas las ventas"],
    kpis: {
      ingresos_totales: formatCurrency(kpis.totalRevenue),
      unidades_vendidas: formatNumber(kpis.unitsSold),
      pedidos: formatNumber(kpis.orders),
      ticket_promedio: formatCurrency(kpis.avgTicket),
      producto_lider: kpis.topProduct
        ? `${kpis.topProduct.product} (${formatCurrency(kpis.topProduct.revenue)}, ${formatPercent(kpis.topProduct.share)} de los ingresos)`
        : "Sin datos",
    },
    top_productos: report.byProduct.slice(0, 5).map((p) => ({
      producto: p.product,
      categoria: p.category,
      ingresos: formatCurrency(p.revenue),
      unidades: formatNumber(p.units),
      participacion: formatPercent(p.share),
    })),
    categorias: report.byCategory.map((c) => ({
      categoria: c.category,
      ingresos: formatCurrency(c.revenue),
      ticket_promedio: formatCurrency(c.avgTicket),
      participacion: formatPercent(c.share),
    })),
    meses: report.byMonth.map((m) => ({
      mes: m.label,
      ingresos: formatCurrency(m.revenue),
      pedidos: formatNumber(m.orders),
    })),
    top_clientes: report.byCustomer.slice(0, 5).map((c) => ({
      cliente: c.customer,
      segmento: c.segment,
      ingresos: formatCurrency(c.revenue),
      participacion: formatPercent(c.share),
    })),
    segmentos: report.bySegment.map((s) => ({
      segmento: s.segment,
      ingresos: formatCurrency(s.revenue),
      participacion: formatPercent(s.share),
    })),
  };
}

const SUMMARY_SYSTEM_PROMPT = [
  "Eres un analista de BI. Redacta la síntesis ejecutiva de un reporte de ventas en español.",
  "Recibirás un JSON con cifras ya calculadas y formateadas por la base de datos.",
  "Reglas obligatorias:",
  "- Devuelve SOLO un objeto JSON válido: {\"bullets\": [\"...\", \"...\"]}.",
  "- Escribe entre 3 y 4 viñetas. Cada una es una frase corta (máximo 22 palabras).",
  "- Usa SOLO las cifras del JSON, escritas exactamente como aparecen. No calcules, redondees ni inventes cifras.",
  "- Habla SOLO de los datos del JSON. No agregues información externa, contexto general, recomendaciones, opiniones ni conocimiento que no esté en el JSON.",
  "- Responde en español, con lenguaje claro y directo. Sin markdown dentro de las viñetas.",
].join("\n");

function parseBullets(content: string): string[] {
  const json = extractJsonObject(content);
  if (json && Array.isArray(json.bullets)) {
    const bullets = json.bullets
      .filter((b): b is string => typeof b === "string")
      .map(cleanBullet)
      .filter((b) => b.length > 0);
    if (bullets.length > 0) return bullets.slice(0, 5);
  }
  // Respaldo: líneas con viñetas.
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^([-*•]|\d+[.)])\s+/.test(l))
    .map(cleanBullet)
    .filter((b) => b.length > 0);
  return lines.slice(0, 5);
}

function cleanBullet(text: string): string {
  return text
    .replace(/^([-*•]|\d+[.)])\s+/, "")
    .replace(/\*\*/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 260);
}

export type SummaryResult = { bullets: string[]; source: AiSource; note: string | null };

export async function summarizeReport(question: string, report: ReportData): Promise<SummaryResult> {
  const fallback = (note: string | null = null): SummaryResult => ({
    bullets: buildFallbackBullets(report),
    source: "rules",
    note,
  });

  if (!isNvidiaConfigured()) return fallback();

  try {
    const content = await callNvidia(
      [
        { role: "system", content: SUMMARY_SYSTEM_PROMPT },
        { role: "user", content: JSON.stringify(buildSummaryPayload(question, report)) },
      ],
      { temperature: 0.2, maxTokens: 1200 },
    );
    const bullets = parseBullets(content);
    if (bullets.length === 0) throw new Error("NVIDIA NIM no devolvió viñetas");
    return { bullets, source: "nvidia", note: null };
  } catch (err) {
    return fallback(`Resumen redactado con reglas locales (NVIDIA NIM no respondió: ${shortError(err)}).`);
  }
}

/** Ayuda de formato para mensajes de alcance. */
export function describePeriod(scope: ScopeInfo): string {
  if (!scope.dateFrom || !scope.dateTo) return "sin fechas";
  return `${formatShortDate(scope.dateFrom)} – ${formatShortDate(scope.dateTo)}`;
}
