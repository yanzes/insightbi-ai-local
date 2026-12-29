// Crea ./data/insightbi.db ejecutando data/seed.sql.
// Uso: npm run seed
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(root, "data");
const dbPath = path.join(dataDir, "insightbi.db");
const seedPath = path.join(dataDir, "seed.sql");

if (!fs.existsSync(seedPath)) {
  console.error("Falta data/seed.sql. Ejecuta primero: npm run generate:data");
  process.exit(1);
}

for (const suffix of ["", "-journal", "-wal", "-shm"]) {
  fs.rmSync(dbPath + suffix, { force: true });
}

const db = new Database(dbPath);
try {
  db.pragma("journal_mode = DELETE");
  db.exec(fs.readFileSync(seedPath, "utf8"));
  const stats = db.prepare("SELECT COUNT(*) AS orders, SUM(units) AS units, ROUND(SUM(revenue), 2) AS revenue FROM sales").get();
  console.log(`Base creada: ${path.relative(root, dbPath)}`);
  console.log(`Pedidos: ${stats.orders} | Unidades: ${stats.units} | Ingresos: ${stats.revenue}`);
  const integrity = db.pragma("integrity_check", { simple: true });
  if (integrity !== "ok") {
    throw new Error(`integrity_check falló: ${integrity}`);
  }
} finally {
  db.close();
}
