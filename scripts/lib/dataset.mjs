// Genera un conjunto de ventas determinista (mismo resultado en cada ejecución).
// Se usa para crear data/sales.csv y data/seed.sql.

export const PRODUCTS = [
  { product: 'Laptop Pro 15"', category: "Tecnología", unitPrice: 1799, minUnits: 1, maxUnits: 3 },
  { product: 'Monitor Ultrawide 34"', category: "Tecnología", unitPrice: 749, minUnits: 1, maxUnits: 6 },
  { product: "Cafetera Expreso Automática", category: "Electrodomésticos", unitPrice: 429, minUnits: 1, maxUnits: 8 },
  { product: "Escritorio Ajustable en Altura", category: "Muebles", unitPrice: 649, minUnits: 1, maxUnits: 5 },
  { product: "Silla de Oficina Ejecutiva", category: "Muebles", unitPrice: 389, minUnits: 1, maxUnits: 10 },
];

export const CUSTOMERS = [
  { customer: "TechCorp Solutions", segment: "Empresarial" },
  { customer: "Empresa Andina S.A.", segment: "Empresarial" },
  { customer: "Startup Nova", segment: "PYMES" },
  { customer: "Distribuidora Norte", segment: "PYMES" },
  { customer: "María González", segment: "Consumidor Final" },
  { customer: "Carlos Ramírez", segment: "Consumidor Final" },
  { customer: "Laura Martínez", segment: "Consumidor Final" },
  { customer: "Andrés Torres", segment: "Consumidor Final" },
];

const DISCOUNTS = [0, 0, 0, 0, 0.03, 0.05, 0.08];
const TOTAL_ORDERS = 280;
const YEAR = 2026;
// Del 1 de enero al 20 de diciembre de 2026 (354 días).
const LAST_DAY_OFFSET = 353;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function isoDate(dayOffset) {
  const d = new Date(Date.UTC(YEAR, 0, 1 + dayOffset));
  return d.toISOString().slice(0, 10);
}

export function buildSalesRows() {
  const rand = mulberry32(20261229);
  const rows = [];
  for (let i = 0; i < TOTAL_ORDERS; i++) {
    const dayOffset = Math.floor(rand() * (LAST_DAY_OFFSET + 1));
    const saleDate = isoDate(dayOffset);
    const p = PRODUCTS[Math.floor(rand() * PRODUCTS.length)];
    const c = CUSTOMERS[Math.floor(rand() * CUSTOMERS.length)];
    const units = p.minUnits + Math.floor(rand() * (p.maxUnits - p.minUnits + 1));
    const discount = DISCOUNTS[Math.floor(rand() * DISCOUNTS.length)];
    const unitPrice = round2(p.unitPrice * (1 - discount));
    const revenue = round2(units * unitPrice);
    rows.push({
      sale_date: saleDate,
      product: p.product,
      category: p.category,
      customer: c.customer,
      segment: c.segment,
      units,
      unit_price: unitPrice,
      revenue,
    });
  }
  // Orden estable: por fecha y luego por producto/cliente para que el id sea reproducible.
  rows.sort((a, b) => {
    if (a.sale_date !== b.sale_date) return a.sale_date < b.sale_date ? -1 : 1;
    if (a.product !== b.product) return a.product < b.product ? -1 : 1;
    if (a.customer !== b.customer) return a.customer < b.customer ? -1 : 1;
    return a.revenue - b.revenue;
  });
  return rows;
}
