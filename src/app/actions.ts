"use server";

// Server Action de Next.js: no expone ninguna ruta /api. La UI llama a esta función
// y la ejecución ocurre en el servidor con SQLite (./data/insightbi.db) + NVIDIA NIM.
// La clave de NVIDIA nunca sale del servidor: solo se lee aquí, en process.env.

import { headers } from "next/headers";
import { answerQuestion } from "@/ai/assistant";
import type { AskResult } from "@/lib/report-types";
import { checkRateLimit, clientKeyFromHeaders } from "@/lib/rate-limit";
import { recordEntry } from "@/lib/access-log";

const MAX_QUESTION_LENGTH = 500;

function textResult(message: string, intent: "info" | "out_of_domain" = "out_of_domain"): AskResult {
  return { kind: "text", intent, message, source: "rules", note: null };
}

function logEntry(userKey: string, question: string, outcome: string): void {
  try {
    recordEntry({ userKey, question, outcome });
  } catch (err) {
    console.error("[access-log]", err);
  }
}

export async function askQuestion(question: string): Promise<AskResult> {
  try {
    if (typeof question !== "string") {
      return textResult("Escribe una pregunta sobre las ventas de la base local.");
    }
    const clean = question.trim().slice(0, MAX_QUESTION_LENGTH);
    if (!clean) {
      return textResult("Escribe una pregunta sobre las ventas de la base local.");
    }

    const requestHeaders = await headers();
    const userKey = clientKeyFromHeaders(requestHeaders);
    const limit = checkRateLimit(userKey);
    if (!limit.allowed) {
      logEntry(userKey, clean, "límite alcanzado");
      const minutes = Math.max(1, Math.ceil(limit.retryAfterSeconds / 60));
      return textResult(
        `Alcanzaste el límite de 5 consultas cada 15 minutos. Inténtalo de nuevo en ${minutes} minuto${minutes === 1 ? "" : "s"}.`,
      );
    }

    const result = await answerQuestion(clean);
    const outcome =
      result.kind === "report"
        ? "reporte"
        : result.intent === "info"
          ? "información"
          : result.intent === "out_of_domain"
            ? "fuera de dominio"
            : "sin datos";
    logEntry(userKey, clean, outcome);
    return result;
  } catch (err) {
    // El detalle queda solo en los logs del servidor; no se envía al navegador.
    console.error("[askQuestion]", err);
    return textResult("No pude completar la consulta. Inténtalo de nuevo en unos segundos.");
  }
}
