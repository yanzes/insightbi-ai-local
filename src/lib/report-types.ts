// Tipos compartidos entre servidor (SQLite + IA) y cliente (UI + exportador HTML).

export type ReportIntent =
  | "overview"
  | "top_products"
  | "avg_ticket_category"
  | "monthly_sales"
  | "top_customers"
  | "segment_distribution"
  | "product_units";

export type PlanIntent = ReportIntent | "info" | "out_of_domain";

export type PlanFilters = {
  dateFrom: string | null;
  dateTo: string | null;
  product: string | null;
  category: string | null;
  customer: string | null;
  segment: string | null;
};

export type QueryPlan = {
  intent: PlanIntent;
  filters: PlanFilters;
  /** SELECT de solo lectura propuesto por NVIDIA (validado, nunca ejecutado directamente). */
  sql: string | null;
  message: string | null;
};

export type AiSource = "nvidia" | "rules";

export type ScopeInfo = {
  rowCount: number;
  dateFrom: string | null;
  dateTo: string | null;
  products: string[];
  categories: string[];
  customers: string[];
  segments: string[];
  counts: {
    products: number;
    categories: number;
    customers: number;
    segments: number;
  };
};

export type KpiData = {
  totalRevenue: number;
  unitsSold: number;
  orders: number;
  avgTicket: number;
  topProduct: { product: string; revenue: number; share: number } | null;
};

export type ProductRow = {
  product: string;
  category: string;
  units: number;
  revenue: number;
  orders: number;
  avgTicket: number;
  share: number;
};

export type CategoryRow = {
  category: string;
  units: number;
  revenue: number;
  orders: number;
  avgTicket: number;
  share: number;
};

export type MonthRow = {
  month: string; // YYYY-MM
  label: string; // "ene 2026"
  units: number;
  revenue: number;
  orders: number;
};

export type CustomerRow = {
  customer: string;
  segment: string;
  units: number;
  revenue: number;
  orders: number;
  share: number;
};

export type SegmentRow = {
  segment: string;
  units: number;
  revenue: number;
  orders: number;
  share: number;
};

export type ExecutedSql = {
  label: string;
  sql: string;
  params: Record<string, string>;
};

export type ReportData = {
  intent: ReportIntent;
  title: string;
  generatedAt: string; // ISO
  generatedAtLabel: string;
  dbPath: string;
  filters: PlanFilters;
  filterSummary: string[];
  rowCountInScope: number;
  kpis: KpiData;
  byProduct: ProductRow[];
  byCategory: CategoryRow[];
  byMonth: MonthRow[];
  byCustomer: CustomerRow[];
  bySegment: SegmentRow[];
  executedSql: ExecutedSql[];
};

export type AskResult =
  | {
      kind: "report";
      intent: ReportIntent;
      title: string;
      bullets: string[];
      report: ReportData;
      source: AiSource;
      summarySource: AiSource;
      note: string | null;
    }
  | {
      kind: "text";
      intent: PlanIntent;
      message: string;
      bullets?: string[];
      source: AiSource;
      note: string | null;
    };

export type AiStatus = {
  configured: boolean;
  model: string;
  providerLabel: string;
};

export const REPORT_INTENTS: ReportIntent[] = [
  "overview",
  "top_products",
  "avg_ticket_category",
  "monthly_sales",
  "top_customers",
  "segment_distribution",
  "product_units",
];

export const INTENT_TITLES: Record<ReportIntent, string> = {
  overview: "Reporte de Ventas",
  top_products: "Top productos por ventas",
  avg_ticket_category: "Ticket promedio por categoría",
  monthly_sales: "Ventas totales por mes",
  top_customers: "Clientes con mayor facturación",
  segment_distribution: "Distribución por segmento de cliente",
  product_units: "Unidades vendidas por producto",
};
