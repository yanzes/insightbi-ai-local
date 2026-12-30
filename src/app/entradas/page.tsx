// Página de registro de entradas: muestra cada consulta hecha en la app,
// con fecha, usuario (IP) y resultado. No es una ruta /api.

import Link from "next/link";
import { ArrowLeft, ListChecks } from "lucide-react";
import { listEntries } from "@/lib/access-log";
import { formatDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Registro de entradas · InsightBI AI Local",
  robots: { index: false, follow: false },
};

export default function EntriesPage() {
  const entries = listEntries(200);

  return (
    <main className="entries-page">
      <header className="entries-head">
        <div>
          <div className="eyebrow">Prueba de concepto</div>
          <h1>Registro de entradas</h1>
          <p>Últimas 200 consultas registradas. Cada entrada muestra fecha, usuario y resultado.</p>
        </div>
        <Link href="/" className="btn">
          <ArrowLeft size={15} />
          Volver al chat
        </Link>
      </header>

      <section className="card entries-card">
        {entries.length === 0 ? (
          <div className="entries-empty">
            <ListChecks size={26} />
            <p>Todavía no hay entradas registradas.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Fecha y hora</th>
                  <th>Usuario</th>
                  <th>Consulta</th>
                  <th>Resultado</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id}>
                    <td className="rank">{e.id}</td>
                    <td>{formatDateTime(e.createdAt)}</td>
                    <td>
                      <span className="cat-badge">{e.userKey}</span>
                    </td>
                    <td>{e.question}</td>
                    <td>
                      <span className="cat-badge">{e.outcome}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
