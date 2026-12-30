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
    dbError = err instanceof Error ? err.message : String(err);
  }

  return <Workspace scope={scope} dbError={dbError} />;
}
