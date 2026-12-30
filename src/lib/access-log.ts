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

// Límite de 5 consultas cada 15 minutos, guardado en la base para compartirlo entre instancias.
export function checkRateLimit(key: string): RateLimitResult {
  return checkRateLimitStored(hashRateKey("ask", key), MAX_REQUESTS, WINDOW_MS);
}

// Límite de intentos de acceso a /entradas: 5 intentos cada 15 minutos por IP.
export function checkLoginRateLimit(key: string): RateLimitResult {
  return checkRateLimitStored(hashRateKey("login", key), LOGIN_MAX_ATTEMPTS, LOGIN_WINDOW_MS);
}
