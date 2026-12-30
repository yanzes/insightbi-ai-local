// Registro de entradas (consultas) de la app, en una base SQLite aparte de solo escritura.
// La base de ventas ./data/insightbi.db sigue siendo de solo lectura.
// En Vercel el sistema de archivos es efímero: el registro se guarda en /tmp de la instancia.

import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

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
  const isVercel = Boolean(process.env.VERCEL);
  const dbPath = isVercel
    ? "/tmp/insightbi-access.db"
    : path.join(process.cwd(), "data", "access-log.db");

  const g = globalThis as LogGlobal;
  if (g.__insightbiLogDb && g.__insightbiLogPath === dbPath) {
    return g.__insightbiLogDb;
  }

  if (!isVercel) {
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
    )`,
  );
  g.__insightbiLogDb = db;
  g.__insightbiLogPath = dbPath;
  return db;
}

export function recordEntry(input: { userKey: string; question: string; outcome: string }): void {
  const db = getLogDb();
  db.prepare(
    "INSERT INTO entries (created_at, user_key, question, outcome) VALUES (?, ?, ?, ?)",
  ).run(
    new Date().toISOString(),
    String(input.userKey || "desconocido").slice(0, 64),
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
    return rows;
  } catch {
    return [];
  }
}
