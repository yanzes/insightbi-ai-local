// Escribe data/sales.csv y data/seed.sql a partir del dataset determinista.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSalesRows } from "./lib/dataset.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = path.join(root, "data");
fs.mkdirSync(dataDir, { recursive: true });

const rows = buildSalesRows();

function sqlValue(v) {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return String(v);
  return `'${String(v).replace(/'/g, "''")}'`;
}

function csvEscape(v) {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// ---------- CSV ----------
const csvHeader = ["sale_date", "product", "category", "customer", "segment", "units", "unit_price", "revenue"];
const csvLines = [csvHeader.join(",")];
for (const r of rows) {
  csvLines.push(csvHeader.map((k) => csvEscape(r[k])).join(","));
}
fs.writeFileSync(path.join(dataDir, "sales.csv"), csvLines.join("\n") + "\n", "utf8");

// ---------- seed.sql ----------
const lines = [];
lines.push("-- InsightBI AI Local - datos de ejemplo (ventas 2026).");
lines.push("-- Generado por scripts/generate-data.mjs. No editar a mano.");
lines.push("-- Uso: npm run seed  (crea ./data/insightbi.db a partir de este archivo)");
lines.push("");
lines.push("BEGIN TRANSACTION;");
lines.push("DROP TABLE IF EXISTS sales;");
lines.push(`CREATE TABLE sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sale_date TEXT NOT NULL,
  product TEXT NOT NULL,
  category TEXT NOT NULL,
  customer TEXT NOT NULL,
  segment TEXT NOT NULL,
  units INTEGER NOT NULL CHECK (units > 0),
  unit_price REAL NOT NULL CHECK (unit_price > 0),
  revenue REAL NOT NULL CHECK (revenue > 0)
);`);
lines.push("");
lines.push("-- Cada fila es un pedido (una línea de venta). revenue = units * unit_price.");
const batchSize = 40;
for (let i = 0; i < rows.length; i += batchSize) {
  const batch = rows.slice(i, i + batchSize);
  const values = batch
    .map(
      (r) =>
        `(${[
          sqlValue(r.sale_date),
          sqlValue(r.product),
          sqlValue(r.category),
          sqlValue(r.customer),
          sqlValue(r.segment),
          sqlValue(r.units),
          sqlValue(r.unit_price),
          sqlValue(r.revenue),
        ].join(", ")})`,
    )
    .join(",\n  ");
  lines.push(
    `INSERT INTO sales (sale_date, product, category, customer, segment, units, unit_price, revenue) VALUES\n  ${values};`,
  );
  lines.push("");
}
lines.push("CREATE INDEX idx_sales_date ON sales(sale_date);");
lines.push("CREATE INDEX idx_sales_product ON sales(product);");
lines.push("CREATE INDEX idx_sales_category ON sales(category);");
lines.push("CREATE INDEX idx_sales_customer ON sales(customer);");
lines.push("CREATE INDEX idx_sales_segment ON sales(segment);");
lines.push("");
lines.push("COMMIT;");
lines.push("");
fs.writeFileSync(path.join(dataDir, "seed.sql"), lines.join("\n"), "utf8");

const revenue = rows.reduce((s, r) => s + r.revenue, 0);
const units = rows.reduce((s, r) => s + r.units, 0);
console.log(`OK: ${rows.length} pedidos, ${units} unidades, ingresos ${revenue.toFixed(2)}`);
console.log("Escrito: data/sales.csv y data/seed.sql");
