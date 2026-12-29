"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BarChart3, Clock, Database, Sparkles } from "lucide-react";
import { askQuestion } from "@/app/actions";
import type { AiStatus, ReportData, ScopeInfo } from "@/lib/report-types";
import { formatNumber } from "@/lib/format";
import ChatPanel, { type ChatMessage } from "./ChatPanel";
import ReportPanel from "./ReportPanel";

function SessionClock() {
  const [label, setLabel] = useState("Sesión local");
  useEffect(() => {
    const update = () => {
      const now = new Date();
      const date = now.toLocaleDateString("es-CO", { day: "2-digit", month: "short" });
      const time = now.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", hour12: false });
      setLabel(`Sesión local · ${date} · ${time}`);
    };
    update();
    const id = window.setInterval(update, 15000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <span className="status-pill" title="Sesión local y hora del equipo">
      <Clock size={13} />
      <span className="clock-text">{label}</span>
    </span>
  );
}

let messageCounter = 0;
function nextId(): string {
  messageCounter += 1;
  return `m${Date.now()}-${messageCounter}`;
}

export default function Workspace({
  scope,
  dbError,
  ai,
}: {
  scope: ScopeInfo | null;
  dbError: string | null;
  ai: AiStatus;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [report, setReport] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);

  const ask = useCallback(async (question: string) => {
    const q = question.trim();
    if (!q || loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setMessages((prev) => [...prev, { id: nextId(), role: "user", text: q }]);

    try {
      const res = await askQuestion(q);
      if (res.kind === "report") {
        setReport(res.report);
        const planLabel = res.source === "nvidia" ? "NVIDIA NIM" : "reglas locales";
        const summaryLabel = res.summarySource === "nvidia" ? "NVIDIA NIM" : "reglas locales";
        setMessages((prev) => [
          ...prev,
          {
            id: nextId(),
            role: "assistant",
            bullets: res.bullets,
            note: res.note,
            meta: `Reporte generado · ${formatNumber(res.report.rowCountInScope)} pedidos · Plan: ${planLabel} · Síntesis: ${summaryLabel}`,
          },
        ]);
      } else {
        // Respuestas informativas, fuera de dominio o sin datos: no se muestra ni se conserva un dashboard.
        setReport(null);
        const meta =
          res.intent === "info"
            ? "Información disponible"
            : res.intent === "out_of_domain"
              ? "Fuera del dominio de ventas · sin dashboard"
              : "Sin ventas para esos filtros · sin dashboard";
        setMessages((prev) => [
          ...prev,
          {
            id: nextId(),
            role: "assistant",
            text: res.message,
            bullets: res.bullets,
            note: res.note,
            meta,
          },
        ]);
      }
    } catch (err) {
      setReport(null);
      const detail = err instanceof Error ? err.message : String(err);
      setMessages((prev) => [
        ...prev,
        {
          id: nextId(),
          role: "assistant",
          text: `No pude completar la consulta: ${detail}`,
          meta: "Error",
        },
      ]);
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">
            <BarChart3 size={18} />
          </span>
          <span className="brand-name">InsightBI AI</span>
          <span className="brand-tag">Local</span>
        </div>
        <div className="topbar-status">
          <SessionClock />
          <span className="status-pill db" title="Base SQLite embebida en el proyecto">
            <span className={`dot ${dbError ? "off" : "on"}`} />
            <Database size={13} />
            <span className="pill-text">
              SQLite · <code>./data/insightbi.db</code>
            </span>
          </span>
          <span
            className={`status-pill ai ${ai.configured ? "on" : "off"}`}
            title={
              ai.configured
                ? `Proveedor de IA: NVIDIA NIM (${ai.model})`
                : "NVIDIA_API_KEY no configurada: se usa el modo determinista de reglas locales"
            }
          >
            <span className={`dot ${ai.configured ? "on" : "off"}`} />
            <Sparkles size={13} />
            <span className="pill-text">{ai.providerLabel}</span>
          </span>
        </div>
      </header>

      <div className="split">
        <ChatPanel scope={scope} dbError={dbError} ai={ai} messages={messages} loading={loading} onAsk={ask} />
        <ReportPanel report={report} dbError={dbError} />
      </div>
    </div>
  );
}
