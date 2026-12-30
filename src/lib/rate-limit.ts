// Límite de peticiones en memoria por instancia del servidor.
// En Vercel cada instancia (función serverless) tiene su propio contador:
// frena ráfagas sencillas y abuso casual, pero no es un límite global.

const WINDOW_MS = 15 * 60_000;
const MAX_REQUESTS = 5;
const MAX_ENTRIES = 5000;

type Bucket = { count: number; resetAt: number };

const globalStore = globalThis as typeof globalThis & {
  __insightbiRate?: Map<string, Bucket>;
};

export type RateLimitResult = { allowed: boolean; retryAfterSeconds: number };

export function checkRateLimit(key: string): RateLimitResult {
  const now = Date.now();
  const store = (globalStore.__insightbiRate ??= new Map<string, Bucket>());
  const bucket = store.get(key);

  if (!bucket || now >= bucket.resetAt) {
    store.set(key, { count: 1, resetAt: now + WINDOW_MS });
    if (store.size > MAX_ENTRIES) {
      for (const [k, v] of store) {
        if (now >= v.resetAt) store.delete(k);
      }
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (bucket.count >= MAX_REQUESTS) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }

  bucket.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

/** Obtiene una clave estable por visitante usando las cabeceras del proxy de Vercel. */
export function clientKeyFromHeaders(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() || headers.get("x-real-ip")?.trim() || "unknown";
  return ip.slice(0, 64);
}
