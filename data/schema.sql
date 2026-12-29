-- Esquema de la base local de InsightBI AI Local (SQLite).
-- Se usa desde scripts/load-csv.mjs al cargar data/sales.csv.

DROP TABLE IF EXISTS sales;

CREATE TABLE sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sale_date TEXT NOT NULL,
  product TEXT NOT NULL,
  category TEXT NOT NULL,
  customer TEXT NOT NULL,
  segment TEXT NOT NULL,
  units INTEGER NOT NULL CHECK (units > 0),
  unit_price REAL NOT NULL CHECK (unit_price > 0),
  revenue REAL NOT NULL CHECK (revenue > 0)
);

CREATE INDEX idx_sales_date ON sales(sale_date);
CREATE INDEX idx_sales_product ON sales(product);
CREATE INDEX idx_sales_category ON sales(category);
CREATE INDEX idx_sales_customer ON sales(customer);
CREATE INDEX idx_sales_segment ON sales(segment);
