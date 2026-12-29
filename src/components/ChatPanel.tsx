"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  Clock,
  Database,
  LoaderCircle,
  Send,
  Sparkles,
} from "lucide-react";
import type { AiStatus, ScopeInfo } from "@/lib/report-types";
import { formatNumber, formatShortDate } from "@/lib/format";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text?: string;
  bullets?: string[];
  note?: string | null;
  meta?: string | null;
};

export const SUGGESTED_QUESTIONS = [
  "Muéstrame el top 5 de productos por ventas",
  "¿Cuál es el ticket promedio por categoría?",
  "Ventas totales por mes",
  "Clientes con mayor facturación",
  "Distribución de ventas por segmento de cliente",
  "¿Qué información tienes?",
];

function ScopeItem({ label, value, title }: { label: string; value: string; title: string }) {
  return (
    <div className="scope-item" title={title}>
      <span className="scope-label">{label}</span>
      <span className="scope-value">{value}</span>
    </div>
  );
}

export default function ChatPanel({
  scope,
  dbError,
  ai,
  messages,
  loading,
  onAsk,
}: {
  scope: ScopeInfo | null;
  dbError: string | null;
  ai: AiStatus;
  messages: ChatMessage[];
  loading: boolean;
  onAsk: (question: string) => void;
}) {
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading]);

  const submit = (value: string) => {
    const q = value.trim();
    if (!q || loading) return;
    setInput("");
    onAsk(q);
    inputRef.current?.focus();
  };

  return (
    <section className="left-panel" aria-label="Chat de preguntas">
      <div className="chat-scroll">
        <div className="welcome">
          <div className="welcome-badge">
            <Sparkles size={13} /> Analista BI local
          </div>
          <h1>Hola, soy tu analista de ventas</h1>
          <p>
            Pregúntame sobre tus ventas en lenguaje natural. Armaré un dashboard con KPIs, gráficos y tablas
            calculados en local.
          </p>
        </div>

        <div className="scope-card">
          <div className="scope-title">
            <Database size={13} />
            Alcance de ventas
          </div>
          {scope ? (
            <>
              <div className="scope-period">
                <Clock size={12} />
                <span>
                  {scope.dateFrom && scope.dateTo
                    ? `${formatShortDate(scope.dateFrom)} – ${formatShortDate(scope.dateTo)}`
                    : "Sin fechas"}
                </span>
                <span className="scope-sep">·</span>
                <span>{formatNumber(scope.rowCount)} pedidos</span>
              </div>
              <div className="scope-grid">
                <ScopeItem
                  label="Producto"
                  value={`${scope.counts.products} productos`}
                  title={scope.products.join(", ")}
                />
                <ScopeItem
                  label="Categoría"
                  value={`${scope.counts.categories} categorías`}
                  title={scope.categories.join(", ")}
                />
                <ScopeItem
                  label="Cliente"
                  value={`${scope.counts.customers} clientes`}
                  title={scope.customers.join(", ")}
                />
                <ScopeItem
                  label="Segmento"
                  value={`${scope.counts.segments} segmentos`}
                  title={scope.segments.join(", ")}
                />
              </div>
            </>
          ) : (
            <div className="scope-missing">
              {dbError ?? "Base local no disponible. Ejecuta `npm run seed`."}
            </div>
          )}
        </div>

        <div className="suggestions">
          <div className="section-label">Preguntas sugeridas</div>
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              className="suggestion"
              onClick={() => submit(q)}
              disabled={loading || Boolean(dbError)}
            >
              <span>{q}</span>
              <ChevronRight size={14} />
            </button>
          ))}
        </div>

        {messages.map((m) => (
          <div key={m.id} className={`msg ${m.role}`}>
            {m.text && <div className="msg-text">{m.text}</div>}
            {m.bullets && m.bullets.length > 0 && (
              <ul className="bullets">
                {m.bullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            )}
            {m.note && <div className="msg-note">{m.note}</div>}
            {m.meta && (
              <div className="msg-meta">
                <Sparkles size={11} />
                <span>{m.meta}</span>
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="msg assistant typing" role="status" aria-live="polite">
            <LoaderCircle size={14} className="spin" />
            <span>Pensando el dashboard</span>
            <span className="dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          submit(input);
        }}
      >
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Pregunta sobre tus ventas…"
          aria-label="Escribe tu pregunta"
          maxLength={400}
          autoComplete="off"
          disabled={Boolean(dbError)}
        />
        <button
          type="submit"
          className="send-btn"
          aria-label="Enviar pregunta"
          title="Enviar pregunta"
          disabled={loading || !input.trim() || Boolean(dbError)}
        >
          <Send size={17} />
        </button>
      </form>
      <div className="composer-foot">
        <span>
          {ai.configured
            ? "Plan de consulta y síntesis: NVIDIA NIM"
            : "Sin NVIDIA_API_KEY: plan y síntesis con reglas locales"}
        </span>
        <span>·</span>
        <span>Cifras: SQLite local</span>
      </div>
    </section>
  );
}
