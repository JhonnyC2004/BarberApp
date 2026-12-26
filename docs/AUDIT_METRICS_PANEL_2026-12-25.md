# Auditoría y plan de acción — `client/src/views/admin/MetricsPanel.tsx`

- **Fecha:** 2026-12-25
- **Objetivo auditado:** [`client/src/views/admin/MetricsPanel.tsx`](../client/src/views/admin/MetricsPanel.tsx) (evaluado junto a `client/src/views/admin/AdminPanel.tsx`, `client/src/views/admin/AdminPanel.test.tsx`, `client/src/views/admin/ClientsPanel.tsx`, `client/src/views/admin/ExpensesPanel.tsx`, `client/src/App.tsx`, `client/src/components/ui/{Card,Button,Badge,BarberAvatar,Skeleton}.tsx`, `client/src/styles.css`, `dist/client/assets/index-Bg7gBuEW.css`, `server/metrics/{metrics,routes}.ts`, `shared/contracts.ts`, `PRODUCT.md` y `docs/UI_DESIGN_MOTION_SKILL.md`)
- **Origen de los cambios auditados:** pasada `/impeccable polish` sobre `MetricsPanel.tsx` ejecutada sin verificación en navegador (el launcher local de `impeccable` no pudo escribir en `C:\Users\jhonn\.impeccable\bin\0.1.56` y ni Docker/PostgreSQL ni la API estaban activos).
- **Conteo de hallazgos:** **13 hallazgos técnicos** (`5` P1 · `4` P2 · `4` P3) + **7 decisiones/ambigüedades abiertas** (`D1`–`D7`).
- **Estado del working tree al generar este plan:**
  - Modificado en esta sesión (`20:38`): `client/src/views/admin/MetricsPanel.tsx` (pasó de 660 a 990 líneas en `HEAD -> working tree`).
  - Modificados fuera de esta sesión (`20:53–20:55`, no auditados aquí): `client/src/App.tsx`, `client/src/api.ts`, `client/src/booking.ts`, `client/src/components/ui/Button.tsx`, `client/src/views/Booking.tsx`, `client/src/views/Booking.test.tsx`, `docs/CRITIQUE_BOOKING_2026-12-25.md`.
  - Validación automática actual: `tsc --noEmit`, `eslint` sobre `MetricsPanel.tsx`, `prettier --check`, `vite build` y `vitest run` (239 tests) en verde, **pero sin cobertura SSR del estado cargado de `MetricsPanel`**.

> **Propósito:** documento de continuidad para la próxima sesión. Permite decidir qué ambigüedades resolver y ejecutar las correcciones en orden de impacto sin tocar `docs/BACKLOG.md`, `docs/PROGRESS.md` ni `docs/REVIEW_CURRENT.md` hasta aprobar el alcance.

---

## 1. Resumen ejecutivo

La pasada de pulido aportó mejoras reales de accesibilidad, semántica HTML y estados vacíos, pero al no contrastarse contra el render real en navegador ni contra el CSS compilado dejó **5 problemas P1** que conviene corregir antes de dar la vista por terminada:

1. **Override silencioso en Tailwind v4 (`M1`):** `PANEL_CARD = "rounded-2xl shadow-[var(--shadow-card)]"` es un **no-op total** porque `Card.tsx` emite `rounded-xl` y `shadow-xs`/`shadow-md`, que aparecen *después* en el CSS compilado (mismo problema estructural documentado para `Booking.tsx` en `docs/CRITIQUE_BOOKING_2026-12-25.md`).
2. **Rotura con 4+ barberos (`M2`):** el cambio a `md:grid-cols-3 md:divide-x md:divide-y-0` rompe espaciado, alineación y bordes si aparecen más de 3 barberos en el rango (p. ej. barberos inactivos con historial en el periodo).
3. **Apretón en escritorio (`M3`):** dentro de `max-w-4xl` (`896px`), las 4 tarjetas KPI solo disponen de `~165 px` útiles; cifras ≥ `$1.000,00` o negativas (`$-1.250,50`) en `text-3xl` arriesgan desbordar tras quitar `overflow-hidden`, y cabeceras con acción se parten en 2 líneas.
4. **Gráfico `Ingresos vs. Gastos` (`M4`):** `preserveAspectRatio="none"` deforma `rx="3"`, `grid-cols-12` satura las etiquetas anuales en `360 px` (`24,5 px/col`), falta escala en eje Y y `<title>` no funciona en táctil.
5. **Ceguera de pruebas (`M5`):** iniciar `loading` en `true` corrigió el parpadeo inicial en navegador, pero dejó `AdminPanel.test.tsx` renderizando solo cabecera + `MetricsSkeleton`; el 100 % del tablero cargado (incluidas las comprobaciones CSP `style=` y paleta `orange|amber`) queda sin probar en `npm test`.

---

## 2. Lo que SÍ conviene conservar del pulido actual

Antes de corregir, preservar explícitamente estos aciertos:

- `<label>` de `Fecha de referencia` usa `<span>` en lugar de `<div>` (HTML5 válido) y el grupo `Periodo` usa `aria-labelledby` con `useId()`.
- `Actualizar` oculta `<RefreshCw>` mientras `loading` es `true`, evitando el doble icono (`Spinner` + `RefreshCw`).
- Arrancar en `loading = true` evita el destello inicial de estado vacío antes del primer `fetch` (solo falta extraer componente presentacional para cubrir SSR).
- La serie del gráfico queda accesible para lectores de pantalla mediante `<table className="sr-only">`.
- `Top servicios` usa `line-clamp-2 leading-snug` en vez de `truncate` (alineado con `docs/UI_DESIGN_MOTION_SKILL.md`).
- Plurales reales (`1 visita` / `3 visitas`) en lugar de `cliente(s)` / `categoría(s)`, y `"—"` en `Ticket promedio` cuando no hay citas completadas.
- Estados vacíos con orientación y foco visible (`focus-visible`) en controles nuevos.
- Rango legible (`1 dic – 31 dic 2026` en `es-EC`) y formato de porcentaje localizado (`42,5%`). *(Nota menor: en `es-EC` Node/ICU produce `1 dic` sin punto, no `1 dic.` como indicó el resumen previo.)*

---

## 3. Catálogo de hallazgos técnicos

### Prioridad P1 — Corregir antes de dar por cerrada la vista

| ID | Área | Ubicación | Problema y evidencia |
|---|---|---|---|
| **M1** | CSS / Design System | `MetricsPanel.tsx:34`<br>`Card.tsx:12-32`<br>`dist/client/assets/index-Bg7gBuEW.css` | **Cascada Tailwind v4 anula `PANEL_CARD`:** el proyecto no usa `tailwind-merge`. En el CSS compilado, `.rounded-2xl` (byte `22804`) va *antes* que `.rounded-xl` (`23051`), y `.shadow-[var(--shadow-card)]` (`35634`) va *antes* que `.shadow-md` (`36269`) y `.shadow-xs` (`36774`). `Card` siempre aplica `rounded-xl` + `shadow-xs`/`shadow-md`, por lo que `PANEL_CARD` no surte efecto en ninguna de las 12 tarjetas donde se usa. **Solución de raíz:** añadir props semánticas en `Card.tsx` (p. ej. `radius`/`elevation`, igual que ya se hizo en `Button.tsx` con `shape`/`elevation`) en vez de pasar clases en conflicto por `className`. |
| **M2** | Layout responsive | `MetricsPanel.tsx:874-879`<br>`server/metrics/metrics.ts:326-346` | **`Rendimiento por barbero` se rompe con 4+ barberos:** `barberPerformance` incluye cualquier barbero con citas en el rango (también inactivos históricos). Con `md:grid-cols-3 md:divide-x md:divide-y-0` y `md:px-5 md:py-0 md:first:pl-0 md:last:pr-0`, la fila 2 queda pegada sin gap ni divisor horizontal, el ítem 3 recibe un borde derecho en el extremo del card (`:not(:last-child)`), y el ítem 4 recibe `md:px-5` desalineándose del ítem 1 (`md:first:pl-0`). Con 2 barberos también queda desbalanceado. **Solución:** usar grid con separación uniforme (`grid gap-4 md:grid-cols-3`) o filas con separador explícito que funcione para `1..N` barberos. |
| **M3** | Layout / Tipografía | `MetricsPanel.tsx:177-218, 549-592, 650-660`<br>`App.tsx:370` | **Ancho insuficiente en escritorio (`max-w-4xl`):** `App.tsx` limita el panel admin a `max-w-4xl` (`896px`). En `lg:grid-cols-4`, cada tarjeta KPI tiene solo **`~165 px` de ancho útil** (`(896 - 32 - 36)/4 - 42`). Tras retirar `overflow-hidden` de `Utilidad neta`, montos como `$1.250,50` o `$-1.250,50` en `text-3xl` black italic (~160–175 px) pueden desbordar. Además, `"INGRESOS BRUTOS"` + `<Badge>` (`~191 px`) y `"EN QUÉ SE GASTA"` + `"Ver gastos >"` (`~249 px` en `~235 px` útiles de `lg:grid-cols-3`) parten el título en dos líneas. **Solución:** decidir si el panel admin sube a `max-w-5xl` (alineado con `TopBar`, ver `D5`) y/o ajustar la escala KPI (`text-2xl xl:text-3xl` + `min-w-0` + encabezados compactos). |
| **M4** | Visualización / 360 px | `MetricsPanel.tsx:110-129, 225-327`<br>`styles.css:514-540` | **Gráfico `Ingresos vs. Gastos` con 4 defectos combinados:** (1) `<svg preserveAspectRatio="none">` deforma `rx="3"` en elipses (también en `AnimatedBar` con `rx="4"`) y redondea las esquinas inferiores sobre la línea base; (2) en vista anual (`12` meses) en `360 px` (`~294 px` útiles), `grid-cols-12` deja `24,5 px/col` en `11px bold`, causando choque o truncado (`M…`, `A…`, `S…`) y barras de ~7 px con < 1 px de separación; (3) no hay etiquetas de escala en eje Y y `<title>` SVG es inaccesible en táctil; (4) `DELAY_CLASSES` termina en índice 6, así que Jul–Dic suben en bloque en la vista anual. |
| **M5** | Testing / CSP | `AdminPanel.test.tsx:44-71`<br>`MetricsPanel.tsx:383` | **0 % de cobertura SSR sobre el tablero cargado:** con `useState(true)`, `renderToString(<MetricsPanel />)` solo renderiza cabecera + `MetricsSkeleton`. Ninguna de las ~450 líneas del estado cargado (`KpiCard`, gráfico, listas, barberos, desglose) pasa por `npm test`, ni siquiera las aserciones de CSP (`style=`) y paleta (`orange\|amber`). **Solución:** exportar un componente presentacional `MetricsPanelContent` (como `AppContent` en `App.tsx`) y añadir tests SSR para estado cargado, pérdida, variación `0%`, sin datos y `atRiskClients`. |

### Prioridad P2 — UX, accesibilidad y robustez

| ID | Área | Ubicación | Problema y evidencia |
|---|---|---|---|
| **M6** | Alineación óptica | `MetricsPanel.tsx:134-145, 664, 777` | **`SectionLink` desalineado fuera de cabeceras:** lleva `-mr-2` pensado solo para alinear a la derecha en `SectionHeader`. Centrado dentro de `EmptyNote` (`Registrar gasto`) queda desplazado 8 px a la derecha; alineado a la izquierda en `clientes en riesgo` (`Ver N más`) queda sangrado 8 px hacia adentro respecto a la lista. **Solución:** prop `align?: "right" \| "left" \| "center"` o aplicar el margen negativo solo en el slot de `SectionHeader`. |
| **M7** | Contraste / WCAG | `MetricsPanel.tsx:553-561` | **Pérdida en `brand-red` sobre `brand-ink`:** `#dc2626` sobre `#0b0d12` ofrece **4.02:1** (solo pasa AA texto grande ≥ 3:1, falla 4.5:1 y genera vibración rojo-negro). **Solución:** mantener el monto en `text-brand-white` (20:1) y comunicar la pérdida con un badge/indicador de alto contraste (p. ej. pill rojo con texto blanco o superficie clara con borde rojo). |
| **M8** | Lógica / Accesibilidad | `MetricsPanel.tsx:571-584` | **Variación `0%` tratada como positiva:** `revenueDeltaPercent >= 0` muestra flecha ascendente `ArrowUpRight` azul y anuncia en `sr-only` `"0% más que el periodo anterior"`. **Solución:** rama neutra para `0` (badge `neutral`, sin flecha de subida, texto `"Sin cambio respecto al periodo anterior"`). |
| **M9** | Estados de error | `MetricsPanel.tsx:386-405, 460-478, 976-986` | **Desacople filtro vs. datos y error duplicado:** (1) si falla un cambio de periodo (`Mes → Año`), el botón `Año` queda `aria-pressed="true"` mientras todo el cuerpo muestra aún datos de `Mes` sin aviso de datos desactualizados; (2) si falla la primera carga (`metrics === null`), aparecen dos avisos seguidos (`<Alert>` + tarjeta fallback que además hardcodea `"Revisa la conexión"` incluso ante `403`, `429` o `500`). **Solución:** si `notice?.kind === "error"` y `!metrics`, integrar el botón `Reintentar` dentro/debajo del error único; si ya había `metrics` de otro periodo, indicar explícitamente que los datos mostrados corresponden al rango anterior o ofrecer reintentar el periodo seleccionado. |

### Prioridad P3 — Limpieza y deuda menor

| ID | Área | Ubicación | Problema y evidencia |
|---|---|---|---|
| **M10** | Mantenibilidad | `MetricsPanel.tsx:1-990` | **Monolito de 990 líneas y código muerto:** el archivo creció +50 % (660 → 990 líneas). `SectionHeader` define `description?: string` sin ningún caller, mientras `Ingresos vs. Gastos` (la única sección con descripción) no usa `SectionHeader`. Conviene extraer subcomponentes/helpers (p. ej. `MetricsChart.tsx` o `metricsFormat.ts`) o compactar las piezas repetidas. |
| **M11** | Consistencia UI | `MetricsPanel.tsx:433, 507, 981`<br>`Button.tsx:13` | **Radios inconsistentes en `Button`:** `Actualizar` y `Hoy` usan `className="rounded-xl"` (cuando `Button` ahora ofrece `shape="xl"`), mientras `Reintentar` quedó en `rounded-lg`. Migrar los tres a `shape="xl"` (o mantener `default` uniforme en el panel). |
| **M12** | Red / UX | `MetricsPanel.tsx:507-513` | **Fetch redundante al pulsar `Hoy`:** si `period === "month"` y `anchorDate` está en el mismo mes que `today` (en otro día), `Hoy` queda habilitado y dispara otro `GET /api/admin/metrics` para exactamente el mismo rango `[startDate, endDate]`. Se puede deshabilitar `Hoy` cuando `today` ya cae dentro de `[metrics.startDate, metrics.endDate]`. |
| **M13** | Identidad visual | `MetricsPanel.tsx:879-884`<br>`BarberAvatar.tsx` | **Foto de respaldo atada al ranking:** `BarberAvatar` recibe `index={idx}` de `barberPerformance` ordenado por recaudación. Si un barbero no tiene el nombre del seed (`Barbero Uno/Dos/Tres`), su foto fallback cambia cuando cambia su posición entre Semana/Mes/Año. Mejor derivar un índice determinista a partir de `barber.barberId`. |

---

## 4. Ambigüedades y decisiones de producto a definir (`D1`–`D7`)

Responder estas preguntas antes de editar en la próxima sesión evita rehacer diseño o copy:

1. **`D1` — Ubicación y acción de `Clientes en riesgo` (`> 30 días`):**
   - El backend (`server/metrics/metrics.ts:437-446`) calcula los clientes en riesgo **al día de hoy**, sin depender del periodo ni de la fecha seleccionada. Hoy viven dentro de `Nuevos vs. Recurrentes` (que sí depende del periodo), y `Ver N más` abre `Clientes` sin prefiltrar por `AT_RISK`.
   - *Opciones:* (a) **Recomendada:** separarlos visualmente con etiqueta clara `"Estado actual (hoy)"` o bloque independiente, y pasar un filtro inicial opcional a `ClientsPanel` (`initialTag="AT_RISK"`) para que `Ver N más` abra directamente la lista filtrada; (b) mantenerlo dentro de la tarjeta aclarando `"Seguimiento actual (sin filtro de periodo)"`.

2. **`D2` — Copy de `Proyectado` en periodos pasados:**
   - En meses/semanas pasadas `projectedRevenueCents` siempre es `0` (solo suma `CONFIRMED` con `startsAt >= now`), mostrando `Proyectado +$0,00 en citas confirmadas` incluso cuando hay citas `CONFIRMED` vencidas pendientes de cierre.
   - *Opciones:* (a) **Recomendada:** mostrar `Proyectado +$X en citas futuras` solo cuando `projectedRevenueCents > 0` (y en periodos pasados o en `0`, mostrar `"Sin ingresos futuros proyectados"` o `"Periodo cerrado"` / indicar si hay citas sin cerrar); (b) dejar el texto fijo.

3. **`D3` — Cantidad en `Top clientes` (3 vs. 5):**
   - El backend devuelve 5 (`metrics.ts:473`), `Top servicios` y `Clientes en riesgo` muestran hasta 5, pero `MetricsPanel.tsx:798` recorta con `.slice(0, 3)` sin aclararlo.
   - *Opciones:* (a) **Recomendada:** mostrar hasta 5 para alinear con `Top servicios` y con el contrato del backend; (b) mantener 3 y titular `"Top 3 clientes"`.

4. **`D4` — Leyenda visible de la variación de ingresos (`revenueDeltaPercent`):**
   - Hoy `"que el periodo anterior"` solo existe en `sr-only`; visualmente el badge solo dice `↗ 12,5%`.
   - *Opciones:* (a) **Recomendada:** añadir texto breve visible (`"vs. mes ant."` / `"vs. sem. ant."` / `"vs. año ant."`, o tooltip + texto en pie) y ocultar la flecha cuando es `0%`; (b) solo `title` nativo.

5. **`D5` — Ancho del panel admin en escritorio (`App.tsx`):**
   - `TopBar` usa `max-w-5xl` (`1024px`), pero `<main>` del admin usa `max-w-4xl` (`896px`), dejando solo `165 px` útiles por KPI en 4 columnas.
   - *Opciones:* (a) **Recomendada:** subir `<main>` del rol `admin` a `max-w-5xl` (consistente con `TopBar`, sube cada KPI a `~197 px` útiles) + ajustar `text-2xl xl:text-3xl`; (b) mantener `max-w-4xl` y usar `sm:grid-cols-2` en los 4 KPIs (2×2 holgado en escritorio) o reducir `text-3xl` → `text-2xl`.

6. **`D6` — Alcance de consistencia con pestañas hermanas:**
   - Decidir si en la próxima sesión tocamos **solo `MetricsPanel.tsx` + `Card.tsx`** o también nivelamos las pequeñas derivas del resto de `admin/`:
     - `AdminPanel.tsx:82-87`: quitar `border-t-4 border-t-brand-blue` y el kicker `"Administración"` duplicado.
     - Unificar `"No-show"` vs. `"No show"` entre `MetricsPanel`, `ClientsPanel` y `AppointmentsPanel`.
     - Consistencia de `Ver todos` en `Top clientes` cuando está vacío (ocultarlo como `En qué se gasta` o mantenerlo siempre).
     - Revisar `$0.00` en `ExpensesPanel.tsx:101` frente a `es-EC`.

7. **`D7` — Diseño del gráfico anual en móvil (`360 px`) y valores táctiles:**
   - *Opciones:* (a) **Recomendada:** añadir marcas mínimas en eje Y (`0`, `max/2`, `max`), sustituir `preserveAspectRatio="none"` por barras HTML/CSS o SVG con `rx` solo superior sin deformación, permitir scroll horizontal suave (`min-w-[440px]`) solo cuando `series.length > 7` (vista anual en móvil), y permitir tocar/seleccionar una barra (o mostrar resumen del punto seleccionado) para ver el monto exacto en móvil; (b) mantener el gráfico sin scroll usando iniciales de mes en `< sm` (`E F M A M J J A S O N D`) con eje Y visible.

---

## 5. Plan de ejecución recomendado para la próxima sesión

### Paso 0 — Preparación y alineación (5 min)
1. Confirmar decisiones `D1`–`D7` con el usuario.
2. Levantar el entorno completo con datos reales del seed demo (`prisma/seed-demo.ts`: 110 citas, 11 gastos, 8 clientes, 3 barberos) para poder verificar visualmente:
   - Encender Docker Desktop → `docker compose up -d db`
   - `npm run db:deploy` (si aplica) y `npm run db:seed:demo` (si la BD está vacía)
   - `npm run dev` (API `:3000` + Vite `:5173`)
   - *(Opcional)* Si se quiere usar `impeccable shot` / `measure align`, ejecutar `.opencode/skills/impeccable/scripts/impeccable.cmd engine-probe` con permisos de red/escritura o definir `IMPECCABLE_HOME` en un directorio escribible.

### Paso 1 — Fundaciones y cobertura de tests (resuelve `M1`, `M5`, `M11`)
1. Añadir soporte limpio de variantes de radio/elevación en `client/src/components/ui/Card.tsx` (sin romper usos actuales) para eliminar el choque de cascada Tailwind v4; retirar `PANEL_CARD` de `MetricsPanel.tsx`.
2. Usar `shape="xl"` en los `<Button>` de `MetricsPanel.tsx` (incluido `Reintentar`).
3. Extraer `MetricsPanelContent` (presentacional puro) en `client/src/views/admin/MetricsPanel.tsx` (o módulo dedicado si se divide por tamaño, `M10`).
4. Ampliar `client/src/views/admin/AdminPanel.test.tsx` (o crear `MetricsPanel.test.tsx`) con renders SSR reales de `MetricsPanelContent`:
   - Estado cargado normal (verificando ausencia de `style=` y `orange|amber` en todo el tablero).
   - Utilidad negativa (`netProfitCents < 0`).
   - Variación `0%`, positiva y negativa.
   - Periodo vacío (`series` en cero, sin gastos, sin citas completadas, sin clientes).
   - `barberPerformance` con 1, 3 y 4 barberos.
   - `atRiskClientsCount > atRiskClients.length`.

### Paso 2 — Layout responsive y gráfico (resuelve `M2`, `M3`, `M4`, `D5`, `D7`)
1. Corregir el grid de `Rendimiento por barbero` para soportar `1..N` barberos sin roturas de filas ni bordes sueltos, y estabilizar el índice de `BarberAvatar` (`M13`).
2. Ajustar ancho del contenedor admin / escala de KPIs y cabeceras con acción para evitar desbordes y saltos de línea incómodos entre `360 px`, `768 px`, `1024 px` y `1280 px`.
3. Rehacer `RevenueExpensesChart` (y revisar `AnimatedBar`):
   - Quitar deformación de `rx` por `preserveAspectRatio="none"` y dejar base plana en el eje X.
   - Añadir eje Y con referencia numérica (`0`, punto medio, máximo) y lectura táctil en móvil.
   - Resolver la densidad de 12 meses en `360 px` según `D7`.
   - Cubrir el stagger para 12 barras (o suavizar la animación sin salto en bloque de Jul–Dic).

### Paso 3 — Estados, contraste, semántica y copy (resuelve `M6`, `M7`, `M8`, `M9`, `M10`, `M12` + `D1`–`D4`, `D6`)
1. Corregir contraste de utilidad negativa sobre tarjeta oscura (`M7`).
2. Corregir rama neutra de `revenueDeltaPercent === 0` (`M8`) y añadir etiqueta de comparación visible (`D4`).
3. Corregir alineación de `SectionLink` (`M6`), eliminar prop muerta `SectionHeader.description` (`M10`) y usar `SectionHeader` en `Ingresos vs. Gastos`.
4. Mejorar manejo de error en primera carga (un solo aviso con `Reintentar`, sin asumir error de red) y en cambio de periodo fallido (indicar claramente desajuste filtro/datos) (`M9`), además de evitar fetch redundante en `Hoy` (`M12`).
5. Aplicar decisiones `D1` (`Clientes en riesgo`), `D2` (`Proyectado`), `D3` (`Top clientes`) y `D6` (coherencia con `AdminPanel`/`ClientsPanel`/`ExpensesPanel`).

### Paso 4 — Verificación real y cierre
1. Inspección visual y funcional en navegador (con datos reales del seed) en **`360×800`**, **`768×1024`** y **`1280×800`**:
   - Probar `Semana`, `Mes` y `Año` (verificar etiquetas del gráfico anual en `360 px`, cero scroll horizontal involuntario).
   - Probar fecha pasada (periodo sin datos y periodo con datos sin proyectado).
   - Probar fallo de red (DevTools Offline) en carga inicial y al cambiar de periodo.
   - Navegar solo con teclado (`Tab` / `Enter` / `Space`) verificando foco visible y orden lógico.
   - Probar `prefers-reduced-motion: reduce`.
2. Ejecutar checklist técnico completo:
   - `npm run typecheck`
   - `npm run lint`
   - `npm run format:check`
   - `npm test`
   - `npm run build`
   - Verificar en `dist/client/assets/*.css` que no queden overrides derrotados por la cascada de Tailwind v4 y que `@media (prefers-reduced-motion: reduce)` siga presente.
