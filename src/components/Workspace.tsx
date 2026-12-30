"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BarChart3, ListChecks, ShieldAlert } from "lucide-react";
import { askQuestion } from "@/app/actions";
import type { ReportData, ScopeInfo } from "@/lib/report-types";
import { formatNumber } from "@/lib/format";
import ChatPanel, { type ChatMessage } from "./ChatPanel";
import ReportPanel from "./ReportPanel";

let messageCounter = 0;
function nextId(): string {
  messageCounter += 1;
  return `m${Date.now()}-${messageCounter}`;
}

function ProofOfConceptModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal poc-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="poc-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <h3 id="poc-title">Prueba de concepto</h3>
            <p>InsightBI AI Local es una demostración técnica.</p>
          </div>
        </div>
        <div className="modal-body poc-body">
          <div className="poc-icon">
            <ShieldAlert size={26} />
          </div>
          <p>
            Esta aplicación es una <strong>prueba de concepto</strong>. Los datos son de ejemplo y las respuestas
            pueden contener errores. No la uses para decisiones reales de negocio.
          </p>
          <p>Cada usuario puede hacer hasta 5 consultas cada 15 minutos.</p>
          <button type="button" className="btn btn-primary poc-btn" onClick={onClose}>
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Workspace({
  scope,
  dbError,
}: {
  scope: ScopeInfo | null;
  dbError: string | null;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [report, setReport] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(false);
  const [showPoc, setShowPoc] = useState(false);
  const loadingRef = useRef(false);

  useEffect(() => {
    try {
      if (!window.sessionStorage.getItem("insightbi-poc-seen")) {
        setShowPoc(true);
      }
    } catch {
      setShowPoc(true);
    }
  }, []);

  const closePoc = useCallback(() => {
    setShowPoc(false);
    try {
      window.sessionStorage.setItem("insightbi-poc-seen", "1");
    } catch {
      // Sin almacenamiento de sesión: se cierra igual.
    }
  }, []);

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
        setMessages((prev) => [
          ...prev,
          {
            id: nextId(),
            role: "assistant",
            bullets: res.bullets,
            note: res.note,
            meta: `Reporte generado · ${formatNumber(res.report.rowCountInScope)} pedidos`,
          },
        ]);
      } else {
        // Respuestas informativas, fuera de dominio o sin datos: no se muestra ni se conserva un dashboard.
        setReport(null);
        const meta =
          res.intent === "info"
            ? "Información disponible"
            : res.intent === "out_of_domain"
              ? "Fuera del dominio de ventas"
              : "Sin ventas para esos filtros";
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
          <span className="brand-tag">Prueba de concepto</span>
        </div>
        <div className="topbar-status">
          <Link href="/entradas" className="status-pill nav-pill">
            <ListChecks size={13} />
            <span>Registro de entradas</span>
          </Link>
        </div>
      </header>

      <div className="split">
        <ChatPanel scope={scope} dbError={dbError} messages={messages} loading={loading} onAsk={ask} />
        <ReportPanel report={report} dbError={dbError} />
      </div>

      {showPoc && <ProofOfConceptModal onClose={closePoc} />}
    </div>
  );
}
