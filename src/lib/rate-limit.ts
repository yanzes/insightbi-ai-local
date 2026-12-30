// Constantes y utilidades del límite de consultas por usuario (IP).
// El contador real vive en la base del registro (ver access-log.ts) para compartirse
// entre las instancias que usen el mismo archivo. Aquí queda un respaldo en memoria
// por si la base no está disponible.

export const WINDOW_MS = 15 * 60_000;
export const MAX_REQUESTS = 5;
export const LOGIN_WINDOW_MS = 15 * 60_000;
export const LOGIN_MAX_ATTEMPTS = 5;
const MAX_ENTRIES = 5000;

type Bucket = { count: number; resetAt: number };

const globalStore = globalThis as typeof globalThis & {
  __insightbiRate?: Map<string, Bucket>;
};

export type RateLimitResult = { allowed: boolean; retryAfterSeconds: number };

/** Respaldo en memoria por instancia, solo si la base falla. */
export function checkRateLimitInMemory(
  key: string,
  max: number = MAX_REQUESTS,
  windowMs: number = WINDOW_MS,
): RateLimitResult {
  const now = Date.now();
  const store = (globalStore.__insightbiRate ??= new Map<string, Bucket>());
  const bucket = store.get(key);

  if (!bucket || now >= bucket.resetAt) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    if (store.size > MAX_ENTRIES) {
      for (const [k, v] of store) {
        if (now >= v.resetAt) store.delete(k);
      }
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (bucket.count >= max) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }

  bucket.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Obtiene una clave estable por visitante con cabeceras que el proxy controla.
 * En Vercel se lee x-vercel-forwarded-for (la fija el proxy y no el cliente) y luego x-real-ip.
 * x-forwarded-for solo se usa fuera de Vercel (desarrollo local), donde el proxy no existe.
 */
export function clientKeyFromHeaders(headers: Headers): string {
  const names = process.env.VERCEL
    ? ["x-vercel-forwarded-for", "x-real-ip"]
    : ["x-forwarded-for", "x-real-ip"];
  for (const name of names) {
    const value = headers.get(name)?.split(",")[0]?.trim();
    if (value) return value.slice(0, 64);
  }
  return "unknown";
}
