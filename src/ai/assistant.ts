// Orquestador de preguntas: plan (NVIDIA o reglas) -> SQLite local -> resumen.
// Solo se ejecuta en el servidor (lo invoca la Server Action src/app/actions.ts).

import { getScope, runReport } from "../db/local-db";
import type { AskResult, ReportIntent, ScopeInfo } from "../lib/report-types";
import { formatShortDate } from "../lib/format";
import {
  DEFAULT_OUT_OF_DOMAIN_MESSAGE,
  describePeriod,
  planQuestion,
  summarizeReport,
} from "./nvidia";

export function buildInfoMessage(scope: ScopeInfo): string {
  const period =
    scope.dateFrom && scope.dateTo
      ? `${formatShortDate(scope.dateFrom)} y ${formatShortDate(scope.dateTo)}`
      : "sin fechas registradas";
  return `Trabajo sobre la base SQLite local ./data/insightbi.db (tabla sales, ${scope.rowCount} pedidos entre ${period}). Cada fila es un pedido con fecha, producto, categoría, cliente, segmento, unidades, precio unitario e ingresos.`;
}

export async function answerQuestion(questionRaw: string): Promise<AskResult> {
  const question = String(questionRaw ?? "").trim().slice(0, 500);
  if (!question) {
    return {
      kind: "text",
      intent: "out_of_domain",
      message: "Escribe una pregunta sobre las ventas de la base local.",
      source: "rules",
      note: null,
    };
  }

  const { plan, source, note } = await planQuestion(question);

  if (plan.intent === "info") {
    const scope = getScope();
    return {
      kind: "text",
      intent: "info",
      message: buildInfoMessage(scope),
      bullets: [
        `Periodo: ${describePeriod(scope)}`,
        `Productos (${scope.counts.products}): ${scope.products.join(", ")}`,
        `Categorías (${scope.counts.categories}): ${scope.categories.join(", ")}`,
        `Clientes (${scope.counts.customers}): ${scope.customers.join(", ")}`,
        `Segmentos (${scope.counts.segments}): ${scope.segments.join(", ")}`,
        "Puedo calcular ingresos, unidades, ticket promedio, rankings y distribución por mes, producto, categoría, cliente o segmento. También entiendo filtros como «solo Tecnología», «en marzo» o «del segmento PYMES».",
      ],
      source,
      note,
    };
  }

  if (plan.intent === "out_of_domain") {
    return {
      kind: "text",
      intent: "out_of_domain",
      message: plan.message || DEFAULT_OUT_OF_DOMAIN_MESSAGE,
      source,
      note,
    };
  }

  const intent = plan.intent as ReportIntent;
  const report = runReport({ intent, filters: plan.filters });

  if (report.rowCountInScope === 0) {
    const scopeText = report.filterSummary.length
      ? ` para los filtros indicados (${report.filterSummary.join("; ")})`
      : "";
    return {
      kind: "text",
      intent,
      message: `No hay ventas en ./data/insightbi.db${scopeText}. No generé un dashboard para no mostrar cifras vacías o inventadas. Ajusta el periodo, producto, categoría, cliente o segmento.`,
      source,
      note,
    };
  }

  const summary = await summarizeReport(question, report);
  const notes = [note, summary.note].filter((n): n is string => Boolean(n));

  return {
    kind: "report",
    intent,
    title: report.title,
    bullets: summary.bullets,
    report,
    source,
    summarySource: summary.source,
    note: notes.length ? notes.join(" ") : null,
  };
}
