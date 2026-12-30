// Registro de entradas (consultas) y contador del límite de consultas.
// Usa una base SQLite aparte de la de ventas (./data/insightbi.db sigue siendo de solo lectura).
// Por defecto: data/access-log.db en local y /tmp/insightbi-access.db en Vercel.
// Se puede apuntar a un archivo compartido con la variable INSIGHTBI_ACCESS_DB.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import {
  LOGIN_MAX_ATTEMPTS,
  LOGIN_WINDOW_MS,
  MAX_REQUESTS,
  WINDOW_MS,
  checkRateLimitInMemory,
  type RateLimitResult,
} from "./rate-limit";

export type AccessEntry = {
  id: number;
  createdAt: string;
  userKey: string;
  question: string;
  outcome: string;
};

type LogGlobal = typeof globalThis & {
  __insightbiLogDb?: Database.Database;
  __insightbiLogPath?: string;
};

function getLogDb(): Database.Database {
  const customPath = (process.env.INSIGHTBI_ACCESS_DB || "").trim();
  const isVercel = Boolean(process.env.VERCEL);
  const dbPath = customPath
    ? customPath
    : isVercel
      ? "/tmp/insightbi-access.db"
      : path.join(process.cwd(), "data", "access-log.db");

  const g = globalThis as LogGlobal;
  if (g.__insightbiLogDb && g.__insightbiLogPath === dbPath) {
    return g.__insightbiLogDb;
  }

  if (!isVercel || customPath) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.exec(
    `CREATE TABLE IF NOT EXISTS entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL,
      user_key TEXT NOT NULL,
      question TEXT NOT NULL,
      outcome TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS rate_limits (
      user_key TEXT PRIMARY KEY,
      count INTEGER NOT NULL,
      reset_at INTEGER NOT NULL
    );`,
  );
  g.__insightbiLogDb = db;
  g.__insightbiLogPath = dbPath;
  return db;
}

/** Oculta parte de la IP antes de guardarla o mostrarla. */
export function maskUserKey(value: string): string {
  const key = String(value || "").trim();
  if (!key || key === "unknown" || key === "desconocido") return "desconocido";
  if (/^\d{1,3}\.\d{1,3}\.\*\.\*$/.test(key)) return key;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(key)) {
    const parts = key.split(".");
    return `${parts[0]}.${parts[1]}.*.*`;
  }
  if (key.includes(":")) {
    const groups = key.split(":").filter(Boolean);
    if (groups.length >= 2) return `${groups[0]}:${groups[1]}:*`;
  }
  return `${key.slice(0, 3)}…`;
}

export function recordEntry(input: { userKey: string; question: string; outcome: string }): void {
  const db = getLogDb();
  db.prepare(
    "INSERT INTO entries (created_at, user_key, question, outcome) VALUES (?, ?, ?, ?)",
  ).run(
    new Date().toISOString(),
    maskUserKey(input.userKey).slice(0, 64),
    String(input.question || "").slice(0, 500),
    String(input.outcome || "").slice(0, 60),
  );
}

export function listEntries(limit = 200): AccessEntry[] {
  const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 500);
  try {
    const rows = getLogDb()
      .prepare(
        "SELECT id, created_at AS createdAt, user_key AS userKey, question, outcome FROM entries ORDER BY id DESC LIMIT ?",
      )
      .all(safeLimit) as AccessEntry[];
    return rows.map((row) => ({ ...row, userKey: maskUserKey(row.userKey) }));
  } catch {
    return [];
  }
}

// La clave guardada es un hash SHA-256; la IP cruda no queda en rate_limits.
function hashRateKey(scope: string, key: string): string {
  return crypto.createHash("sha256").update(`${scope}:${String(key)}`).digest("hex");
}

// ---------------------------------------------------------------------------
// Límite compartido con Redis (Upstash REST / Vercel KV)
// ---------------------------------------------------------------------------
// En Vercel el archivo SQLite de /tmp es temporal y propio de cada instancia.
// Si hay un Redis configurado (UPSTASH_REDIS_REST_URL/TOKEN o KV_REST_API_URL/TOKEN),
// el contador vive ahí y se comparte entre todas las instancias.

type SharedConfig = { url: string; token: string };

type SharedWarnGlobal = typeof globalThis & { __insightbiSharedWarned?: boolean };

function sharedConfig(): SharedConfig | null {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || "").trim();
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || "").trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ""), token };
}

// Script atómico: incrementa el contador y fija la expiración solo en el primer incremento.
// Devuelve [count, pttl].
const FIXED_WINDOW_SCRIPT = [
  "local count = redis.call('INCR', KEYS[1])",
  "if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end",
  "local ttl = redis.call('PTTL', KEYS[1])",
  "if ttl < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]); ttl = tonumber(ARGV[1]) end",
  "return {count, ttl}",
].join("\n");

async function checkRateLimitShared(
  hashedKey: string,
  max: number,
  windowMs: number,
): Promise<RateLimitResult | null> {
  const config = sharedConfig();
  if (!config) {
    if (process.env.VERCEL) {
      const g = globalThis as SharedWarnGlobal;
      if (!g.__insightbiSharedWarned) {
        g.__insightbiSharedWarned = true;
        console.warn(
          "[rate-limit] Sin Redis compartido configurado: el límite usa SQLite en /tmp y no se comparte entre instancias.",
        );
      }
    }
    return null;
  }

  try {
    const res = await fetch(config.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(["EVAL", FIXED_WINDOW_SCRIPT, "1", hashedKey, String(windowMs)]),
      signal: AbortSignal.timeout(2500),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Redis respondió HTTP ${res.status}`);
    const data = (await res.json()) as { result?: unknown };
    const result = Array.isArray(data.result) ? data.result : null;
    const count = Number(result?.[0]);
    const ttl = Number(result?.[1]);
    if (!Number.isFinite(count) || count <= 0) throw new Error("Respuesta de Redis inválida");
    if (count > max) {
      const waitMs = Number.isFinite(ttl) && ttl > 0 ? ttl : windowMs;
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  } catch (err) {
    console.error("[rate-limit-shared]", err);
    // Si Redis falla, se usa el respaldo local para no dejar el chat sin límite.
    return null;
  }
}

function checkRateLimitStored(hashedKey: string, max: number, windowMs: number): RateLimitResult {
  try {
    const db = getLogDb();
    const now = Date.now();
    const check = db.transaction((userKey: string): RateLimitResult => {
      db.prepare("DELETE FROM rate_limits WHERE reset_at <= ?").run(now);
      const row = db
        .prepare("SELECT count, reset_at AS resetAt FROM rate_limits WHERE user_key = ?")
        .get(userKey) as { count: number; resetAt: number } | undefined;

      if (!row || now >= row.resetAt) {
        db.prepare(
          "INSERT INTO rate_limits (user_key, count, reset_at) VALUES (?, 1, ?) ON CONFLICT(user_key) DO UPDATE SET count = 1, reset_at = excluded.reset_at",
        ).run(userKey, now + windowMs);
        return { allowed: true, retryAfterSeconds: 0 };
      }

      if (row.count >= max) {
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil((row.resetAt - now) / 1000)),
        };
      }

      db.prepare("UPDATE rate_limits SET count = count + 1 WHERE user_key = ?").run(userKey);
      return { allowed: true, retryAfterSeconds: 0 };
    });
    return check.immediate(hashedKey);
  } catch (err) {
    console.error("[rate-limit-db]", err);
    return checkRateLimitInMemory(hashedKey, max, windowMs);
  }
}

// Límite de 5 consultas cada 15 minutos. Usa Redis compartido si está configurado;
// si no, la base SQLite local (con respaldo en memoria).
export async function checkRateLimit(key: string): Promise<RateLimitResult> {
  const hashed = hashRateKey("ask", key);
  const shared = await checkRateLimitShared(hashed, MAX_REQUESTS, WINDOW_MS);
  if (shared) return shared;
  return checkRateLimitStored(hashed, MAX_REQUESTS, WINDOW_MS);
}

// Límite de intentos de acceso a /entradas: 5 intentos cada 15 minutos por IP.
export async function checkLoginRateLimit(key: string): Promise<RateLimitResult> {
  const hashed = hashRateKey("login", key);
  const shared = await checkRateLimitShared(hashed, LOGIN_MAX_ATTEMPTS, LOGIN_WINDOW_MS);
  if (shared) return shared;
  return checkRateLimitStored(hashed, LOGIN_MAX_ATTEMPTS, LOGIN_WINDOW_MS);
}
