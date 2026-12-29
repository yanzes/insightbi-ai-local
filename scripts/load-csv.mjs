// Reconstruye ./data/insightbi.db cargando data/sales.csv con data/schema.sql.
// Uso: npm run db:load-csv
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(root, "data");
const dbPath = path.join(dataDir, "insightbi.db");
const csvPath = path.join(dataDir, "sales.csv");
const schemaPath = path.join(dataDir, "schema.sql");

if (!fs.existsSync(csvPath)) {
  console.error("Falta data/sales.csv. Ejecuta primero: npm run generate:data");
  process.exit(1);
}

// Parser CSV mínimo compatible con RFC 4180 (campos entre comillas, comillas dobles escapadas).
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0] !== "") rows.push(row);
  }
  return rows;
}

const parsed = parseCsv(fs.readFileSync(csvPath, "utf8"));
const header = parsed[0];
const records = parsed.slice(1);
const required = ["sale_date", "product", "category", "customer", "segment", "units", "unit_price", "revenue"];
for (const col of required) {
  if (!header.includes(col)) {
    console.error(`La columna ${col} no existe en data/sales.csv`);
    process.exit(1);
  }
}

for (const suffix of ["", "-journal", "-wal", "-shm"]) {
  fs.rmSync(dbPath + suffix, { force: true });
}

const db = new Database(dbPath);
try {
  db.pragma("journal_mode = DELETE");
  db.exec(fs.readFileSync(schemaPath, "utf8"));
  const insert = db.prepare(
    `INSERT INTO sales (sale_date, product, category, customer, segment, units, unit_price, revenue)
     VALUES (@sale_date, @product, @category, @customer, @segment, @units, @unit_price, @revenue)`,
  );
  const insertMany = db.transaction((rows) => {
    for (const r of rows) {
      const record = {};
      for (const col of required) {
        const raw = r[header.indexOf(col)];
        record[col] = col === "units" ? parseInt(raw, 10) : col === "unit_price" || col === "revenue" ? Number(raw) : raw;
      }
      if (
        !record.sale_date ||
        !record.product ||
        !Number.isFinite(record.units) ||
        !Number.isFinite(record.unit_price) ||
        !Number.isFinite(record.revenue)
      ) {
        throw new Error(`Fila inválida en CSV: ${JSON.stringify(r)}`);
      }
      insert.run(record);
    }
  });
  insertMany(records);
  const stats = db.prepare("SELECT COUNT(*) AS orders, SUM(units) AS units, ROUND(SUM(revenue), 2) AS revenue FROM sales").get();
  console.log(`Base creada desde CSV: ${path.relative(root, dbPath)}`);
  console.log(`Pedidos: ${stats.orders} | Unidades: ${stats.units} | Ingresos: ${stats.revenue}`);
} finally {
  db.close();
}
