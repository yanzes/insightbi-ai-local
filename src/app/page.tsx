// Página principal (Server Component). Lee el alcance real de ./data/insightbi.db
// y el estado de NVIDIA NIM, y los pasa a la UI cliente. No hay rutas /api.

import { getAiStatus } from "@/ai/nvidia";
import Workspace from "@/components/Workspace";
import { getScope } from "@/db/local-db";
import type { AiStatus, ScopeInfo } from "@/lib/report-types";

export const dynamic = "force-dynamic";

export default function HomePage() {
  let scope: ScopeInfo | null = null;
  let dbError: string | null = null;
  try {
    scope = getScope();
  } catch (err) {
    dbError = err instanceof Error ? err.message : String(err);
  }
  const ai: AiStatus = getAiStatus();

  return <Workspace scope={scope} dbError={dbError} ai={ai} />;
}
