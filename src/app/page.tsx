// Página principal (Server Component). Lee el alcance real de ./data/insightbi.db
// y lo pasa a la UI cliente. No hay rutas /api.

import Workspace from "@/components/Workspace";
import { getScope } from "@/db/local-db";
import type { ScopeInfo } from "@/lib/report-types";

export const dynamic = "force-dynamic";

export default function HomePage() {
  let scope: ScopeInfo | null = null;
  let dbError: string | null = null;
  try {
    scope = getScope();
  } catch (err) {
    // El detalle queda solo en los logs del servidor; no se envía al navegador.
    console.error("[home]", err);
    dbError = "No se pudo leer la base local de ventas. Revisa la configuración del servidor.";
  }

  return <Workspace scope={scope} dbError={dbError} />;
}
