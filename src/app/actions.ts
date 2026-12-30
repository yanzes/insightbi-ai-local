"use server";

// Server Action de Next.js: no expone ninguna ruta /api. La UI llama a esta función
// y la ejecución ocurre en el servidor con SQLite (./data/insightbi.db) + NVIDIA NIM.
// La clave de NVIDIA nunca sale del servidor: solo se lee aquí, en process.env.

import { headers } from "next/headers";
import { answerQuestion } from "@/ai/assistant";
import type { AskResult } from "@/lib/report-types";
import { clientKeyFromHeaders } from "@/lib/rate-limit";
import { checkLoginRateLimit, checkRateLimit, recordEntry } from "@/lib/access-log";
import {
  MAX_KEY_LENGTH,
  clearEntriesUnlocked,
  entriesProtectionConfigured,
  setEntriesUnlocked,
  verifyEntriesKey,
} from "@/lib/entries-auth";

export type UnlockResult = { ok: boolean; message: string };

/** Desbloquea el registro de entradas con la clave del servidor (ENTRIES_ACCESS_KEY). */
export async function unlockEntries(password: string): Promise<UnlockResult> {
  try {
    if (!entriesProtectionConfigured()) {
      return { ok: false, message: "El registro está bloqueado en el servidor." };
    }
    const requestHeaders = await headers();
    const userKey = clientKeyFromHeaders(requestHeaders);
    const limit = await checkLoginRateLimit(userKey);
    if (!limit.allowed) {
      const minutes = Math.max(1, Math.ceil(limit.retryAfterSeconds / 60));
      return {
        ok: false,
        message: `Demasiados intentos. Inténtalo de nuevo en ${minutes} minuto${minutes === 1 ? "" : "s"}.`,
      };
    }
    if (
      typeof password !== "string" ||
      password.trim().length > MAX_KEY_LENGTH ||
      !verifyEntriesKey(password)
    ) {
      return { ok: false, message: "Clave incorrecta." };
    }
    await setEntriesUnlocked();
    return { ok: true, message: "" };
  } catch {
    return { ok: false, message: "No pude validar la clave. Inténtalo de nuevo." };
  }
}

/** Cierra la sesión del registro de entradas. */
export async function lockEntries(): Promise<void> {
  await clearEntriesUnlocked();
}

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
    const limit = await checkRateLimit(userKey);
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
