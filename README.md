# InsightBI AI Local

Aplicación web local de Business Intelligence conversacional: replica la experiencia de **InsightBI AI** (panel de chat oscuro a la izquierda, reporte BI claro a la derecha) y funciona **100 % en tu equipo**, con **SQLite embebida en el repositorio** y **NVIDIA NIM** para interpretar preguntas y redactar la síntesis.

- **Sin Supabase** y sin autenticación en la nube.
- **Sin API propia**: no hay `src/app/api/**`, ni FastAPI, ni servidor HTTP aparte para consultas. La UI llama a una **Server Action** de Next.js (`src/app/actions.ts`) que ejecuta el módulo de base de datos local.
- **Cifras verificables**: NVIDIA solo traduce la pregunta a un plan de consulta validado (intención + filtros + `SELECT` de solo lectura) y redacta las viñetas. Todos los KPIs, porcentajes, gráficos y tablas salen de consultas SQL ejecutadas contra `./data/insightbi.db`.
- **Modo de respaldo**: si `NVIDIA_API_KEY` no está configurada (o NVIDIA NIM no responde), un planificador determinista de reglas locales mantiene la demo funcionando.

## Requisitos

- Node.js 20.9 o superior (probado con Node 26 y npm 11).
- Windows, macOS o Linux.

## Puesta en marcha

```bash
# 1. Instalar dependencias
npm install

# 2. Configurar variables de entorno
#    Copia .env.local.example a .env.local (ya viene creado con la clave vacía)
#    y coloca tu clave de NVIDIA NIM en NVIDIA_API_KEY.
#    Sin clave, la app funciona en modo reglas locales.

# 3. Crear/sembrar la base SQLite local ./data/insightbi.db
npm run seed

# 4. Arrancar en local
npm run dev
```

Abre <http://127.0.0.1:3000>.

Para producción local:

```bash
npm run build
npm run start
```

### Variables de entorno (`.env.local`)

```env
# Clave de NVIDIA NIM. Vacía = modo reglas local (sin llamadas a NVIDIA).
NVIDIA_API_KEY=nvapi-...
# Modelo de NVIDIA NIM (API compatible con OpenAI).
NVIDIA_MODEL=qwen/qwen4-35b-a3b
# Opcional: otro endpoint compatible.
# NVIDIA_BASE_URL=https://integrate.api.nvidia.com/v1
# Clave para ver /entradas (mínimo 8 caracteres). Opcional: si falta, se usa una clave integrada (solo se guarda su hash).
ENTRIES_ACCESS_KEY=cambia-esta-clave
# Opcional: ruta de la base SQLite del registro y del límite de consultas.
# INSIGHTBI_ACCESS_DB=/ruta/compartida/access-log.db
```

La clave se obtiene en <https://build.nvidia.com>. La app llama a `https://integrate.api.nvidia.com/v1/chat/completions` con `Authorization: Bearer $NVIDIA_API_KEY`. El estado del proveedor se muestra en la topbar: `NVIDIA NIM · <modelo>` o `NVIDIA NIM · modo reglas local`.

## Base de datos local

| Archivo | Descripción |
| --- | --- |
| `data/insightbi.db` | Base SQLite del proyecto (se abre en modo solo lectura desde la app). |
| `data/seed.sql` | Esquema + `INSERT` de los 280 pedidos de ejemplo (2026). Lo usa `npm run seed`. |
| `data/sales.csv` | Los mismos pedidos en CSV. Lo usa `npm run db:load-csv`. |
| `data/schema.sql` | Esquema usado por el cargador CSV. |

Scripts:

```bash
npm run seed            # Recrea ./data/insightbi.db desde data/seed.sql
npm run db:load-csv     # Recrea ./data/insightbi.db cargando data/sales.csv
npm run generate:data   # Regenera data/seed.sql y data/sales.csv (dataset determinista)
npm run verify          # Verifica cifras, validador SQL, preguntas y exportador HTML
```

Tabla `sales` (cada fila es un pedido):

`sale_date`, `product`, `category`, `customer`, `segment`, `units`, `unit_price`, `revenue` (con `revenue = units * unit_price`).

Datos de ejemplo alineados con las capturas:

- **Productos**: Laptop Pro 15", Monitor Ultrawide 34", Cafetera Expreso Automática, Escritorio Ajustable en Altura, Silla de Oficina Ejecutiva.
- **Categorías**: Tecnología, Electrodomésticos, Muebles.
- **Clientes**: TechCorp Solutions, Empresa Andina S.A., Startup Nova, Distribuidora Norte, María González, Carlos Ramírez, Laura Martínez, Andrés Torres.
- **Segmentos**: Empresarial, PYMES, Consumidor Final.
- **Periodo**: 2026-01-01 a 2026-12-20.

## Estructura del proyecto

```
data/
  insightbi.db          Base SQLite generada
  seed.sql              Esquema + inserts de ejemplo
  sales.csv             Datos de ejemplo en CSV
  schema.sql            Esquema para el cargador CSV
scripts/
  seed.mjs              Crea la BD desde seed.sql
  load-csv.mjs          Crea la BD desde sales.csv
  generate-data.mjs     Regenera seed.sql y sales.csv
  verify.ts             Verificación numérica y funcional
src/
  app/
    actions.ts          Server Action askQuestion (no es una ruta /api)
    page.tsx            Server Component: alcance de BD + estado de IA
    layout.tsx, globals.css
  ai/
    nvidia.ts           Cliente NVIDIA NIM + planificador de reglas + resumen
    assistant.ts        Orquestación pregunta -> plan -> SQLite -> síntesis
  components/
    Workspace.tsx       Topbar + split-screen + estado del chat
    ChatPanel.tsx       Panel izquierdo oscuro (bienvenida, alcance, sugerencias, chat)
    ReportPanel.tsx     Panel derecho claro (KPIs, gráficos, tablas, modal SQL)
    Charts.tsx          Gráficos Recharts
  db/
    local-db.ts         Apertura SQLite, validación SQL de solo lectura, consultas agregadas
  lib/
    report-types.ts     Tipos compartidos
    format.ts           Formato único de moneda (USD, es-CO), números y porcentajes
  reports/
    html-exporter.ts    Reporte HTML autocontenido (CSS + SVG embebidos)
```

## Cómo se garantiza la precisión numérica

1. **Plan**: `src/ai/nvidia.ts` envía a NVIDIA NIM el catálogo real (productos, categorías, clientes, segmentos y periodo leídos de la BD) y pide un JSON con `intent`, `filters`, `sql` y `message`.
2. **Validación**: `sanitizePlan` comprueba que la intención sea una de las permitidas, que los filtros existan realmente en la BD y que el `sql` propuesto pase `validateReadOnlySql` (solo `SELECT`/`WITH`, una sentencia, sin `INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `ATTACH`, `PRAGMA`, etc.).
3. **Ejecución**: `src/db/local-db.ts` construye las consultas agregadas canónicas con filtros parametrizados y las ejecuta sobre una conexión SQLite `readonly` + `query_only`. El `sql` del modelo nunca se ejecuta: solo se valida y se guarda en el plan.
4. **Síntesis**: NVIDIA recibe las cifras ya calculadas y formateadas y solo redacta 3–4 viñetas. Si no hay clave, las viñetas se generan con reglas locales a partir de los mismos datos.
5. **Fuera de dominio o sin datos**: si la pregunta no trata de ventas, o los filtros no tienen pedidos, la app responde con texto y **no** muestra ni conserva un dashboard.

Intenciones soportadas: `overview`, `top_products`, `avg_ticket_category`, `monthly_sales`, `top_customers`, `segment_distribution`, `product_units`, además de `info` y `out_of_domain`.

## Uso

- Haz clic en una pregunta sugerida o escribe la tuya en el panel izquierdo.
- El panel derecho muestra el reporte: 4 tarjetas KPI (ingresos totales, unidades vendidas, producto líder, ingreso/ticket promedio), barras de ingresos por producto, anillo por categoría, barras de unidades vendidas, sección de enfoque según la pregunta y tabla **Detalle de Productos**.
- **Exportar HTML** descarga un archivo `.html` autocontenido (estilos y gráficos SVG embebidos, sin scripts ni recursos externos).

Ejemplos de preguntas con filtros entendidos por las reglas locales:

- `Ventas de Tecnología en marzo`
- `Top productos de Muebles del segmento PYMES`
- `ticket promedio de Tecnología`
- `Clientes con mayor facturación`
- `Ventas totales por mes`
- `¿Qué información tienes?`
- `¿Quién ganó el mundial?` → respuesta fuera de dominio, sin dashboard.

> Moneda unificada: USD con formato `es-CO` (por ejemplo `US$ 677.787`). Todos los porcentajes y promedios se muestran con el mismo formato en KPIs, gráficos, tablas y HTML exportado.

## Verificación

```bash
npm run verify
```

Comprueba, entre otras cosas: que el validador bloquee escritura y `PRAGMA`; que ingresos, unidades, pedidos y ticket promedio coincidan con `SUM`/`COUNT` calculados de forma independiente sobre `./data/insightbi.db`; que las sumas por producto, categoría, mes, cliente y segmento cuadren con el total; que los filtros combinados coincidan con SQL directo; que cada pregunta sugerida produzca el tipo de respuesta esperado; que las preguntas fuera de dominio no generen dashboard; y que el HTML exportado no tenga recursos externos.

## Seguridad

- **La clave de NVIDIA vive solo en el servidor.** Se lee con `process.env.NVIDIA_API_KEY` dentro de `src/ai/nvidia.ts`, que solo ejecuta la Server Action. No tiene prefijo `NEXT_PUBLIC_`, nunca se envía al navegador y no se imprime en la UI ni en los errores.
- **`.env.local` no se sube al repo.** `.gitignore` excluye `.env`, `.env.local` y `.env.*` (solo se versiona `.env.local.example` con la clave vacía). En Vercel la clave se configura como variable de entorno del proyecto.
- **Solo lectura en la base.** SQLite se abre con `readonly: true` y `query_only = ON`; las consultas se construyen con filtros parametrizados y el `sql` que propone el modelo nunca se ejecuta.
- **Límite de consultas compartido.** `askQuestion` permite 5 consultas cada 15 minutos por IP y `unlockEntries` permite 5 intentos de clave. Si defines `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN` (o `KV_REST_API_URL` y `KV_REST_API_TOKEN` de Vercel KV), el contador vive en Redis y se comparte entre todas las instancias; se actualiza con un script Lua atómico. Sin Redis, el contador se guarda en la tabla `rate_limits` de la base del registro (`data/access-log.db` en local, `/tmp/insightbi-access.db` en Vercel o `INSIGHTBI_ACCESS_DB`). En Vercel `/tmp` es efímero y propio de cada instancia; usa Redis para producción.
- **Registro de entradas protegido.** `/entradas` pide la clave `ENTRIES_ACCESS_KEY` y guarda una cookie `httpOnly` con un hash. Si la variable no está configurada, se usa una clave integrada que solo existe como hash en el servidor. Las IPs se guardan y se muestran enmascaradas (`203.0.*.*`).
- **Cabeceras de seguridad.** `next.config.ts` añade CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` y HSTS, y oculta `X-Powered-By`.
- **Errores genéricos.** Los detalles de fallos se registran en el servidor, no se devuelven al navegador.
- **Datos de ejemplo.** `data/insightbi.db` contiene 280 pedidos ficticios. No subas datos reales de clientes a un repo público.

## Despliegue en Vercel

1. Sube el repo a GitHub (rama `main`).
2. En <https://vercel.com/new>, importa el repo. Framework: **Next.js**. No hace falta cambiar comandos de build.
3. En **Settings → Environment Variables**, agrega:
   - `NVIDIA_API_KEY` = tu clave de NVIDIA NIM (marca Production, Preview y Development según prefieras).
   - `NVIDIA_MODEL` = `qwen/qwen4-35b-a3b` (opcional; si falta se usa ese valor por defecto).
4. Deploy. La base `data/insightbi.db` se incluye en la función mediante `outputFileTracingIncludes` en `next.config.ts` y se lee en modo solo lectura.

Con la CLI de Vercel también puedes hacerlo así:

```bash
npx vercel login
npx vercel link
npx vercel env add NVIDIA_API_KEY production
npx vercel env add NVIDIA_MODEL production
npx vercel --prod
```

## Limitaciones conocidas

- Si NVIDIA devuelve un JSON inválido o falla la red, la app aplica el respaldo local (planificador de reglas) y lo indica en el chat.
- El planificador de reglas locales reconoce español básico (meses, trimestres, nombres de producto, categoría, cliente, segmento y año); preguntas más libres dependen de NVIDIA NIM.
- En Vercel la base del registro y del límite vive en `/tmp`, que es efímero y propio de cada instancia. El límite se comparte solo si `INSIGHTBI_ACCESS_DB` apunta a un almacenamiento compartido.
