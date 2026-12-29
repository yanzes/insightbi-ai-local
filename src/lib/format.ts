// Formato numérico y de moneda unificado para toda la app y el reporte HTML.

const CURRENCY = "USD";
const LOCALE = "es-CO";

const currencyFmt = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: CURRENCY,
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const compactCurrencyFmt = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: CURRENCY,
  notation: "compact",
  maximumFractionDigits: 1,
});

const numberFmt = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const decimalFmt = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percentFmt = new Intl.NumberFormat(LOCALE, {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Moneda única en toda la pantalla: USD con separadores es-CO. Ej: "US$ 1.234.567". */
export function formatCurrency(value: number): string {
  if (!Number.isFinite(value)) return currencyFmt.format(0);
  return currencyFmt.format(value);
}

export function formatCompactCurrency(value: number): string {
  if (!Number.isFinite(value)) return compactCurrencyFmt.format(0);
  return compactCurrencyFmt.format(value);
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return numberFmt.format(value);
}

export function formatDecimal(value: number): string {
  if (!Number.isFinite(value)) return "0,0";
  return decimalFmt.format(value);
}

/** Recibe una fracción (0.234) y devuelve "23,4 %". */
export function formatPercent(fraction: number): string {
  if (!Number.isFinite(fraction)) return "0,0 %";
  return `${percentFmt.format(fraction * 100)} %`;
}

const MONTHS_ES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "2026-03" -> "mar 2026" */
export function formatMonthLabel(month: string): string {
  const [y, m] = month.split("-");
  const idx = Number(m) - 1;
  if (!y || idx < 0 || idx > 11) return month;
  return `${MONTHS_ES[idx]} ${y}`;
}

/** "2026-03-15" -> "15 mar 2026" */
export function formatShortDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const idx = Number(parts[1]) - 1;
  if (idx < 0 || idx > 11) return isoDate;
  return `${Number(parts[2])} ${MONTHS_ES[idx]} ${parts[0]}`;
}

/** Etiqueta corta para ejes de gráficos: "Silla de Oficina Ejecutiva" -> "Silla de Oficina". */
export function shortProductLabel(product: string): string {
  return product
    .replace(/\s+\d+("|”)/g, "")
    .replace(/\s+(Automática|en Altura|Ejecutiva)$/i, "")
    .trim();
}

const dateTimeFmt = new Intl.DateTimeFormat(LOCALE, {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return dateTimeFmt.format(d).replace(/\u00a0/g, " ");
}
