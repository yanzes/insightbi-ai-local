"use server";

// Server Action de Next.js: no expone ninguna ruta /api. La UI llama a esta función
// y la ejecución ocurre en el servidor con SQLite (./data/insightbi.db) + NVIDIA NIM.
// La clave de NVIDIA nunca sale del servidor: solo se lee aquí, en process.env.

import { headers } from "next/headers";
import { answerQuestion } from "@/ai/assistant";
import type { AskResult } from "@/lib/report-types";
import { checkRateLimit, clientKeyFromHeaders } from "@/lib/rate-limit";

const MAX_QUESTION_LENGTH = 500;

function textResult(message: string, intent: "info" | "out_of_domain" = "out_of_domain"): AskResult {
  return { kind: "text", intent, message, source: "rules", note: null };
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
    const limit = checkRateLimit(clientKeyFromHeaders(requestHeaders));
    if (!limit.allowed) {
      return textResult(
        `Demasiadas preguntas seguidas. Espera ${limit.retryAfterSeconds} segundos e inténtalo de nuevo.`,
      );
    }

    return await answerQuestion(clean);
  } catch (err) {
    // El detalle queda solo en los logs del servidor; no se envía al navegador.
    console.error("[askQuestion]", err);
    return textResult("No pude completar la consulta. Inténtalo de nuevo en unos segundos.");
  }
}
