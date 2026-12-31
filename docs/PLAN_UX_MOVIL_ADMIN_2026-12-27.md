# Plan de Optimización UX/UI Móvil — Panel de Administración

**Fecha:** 2026-12-27  
**Objetivo:** Reducir la densidad de información en pantallas móviles (`360–640 px`) para que el administrador pueda ver lo importante en el primer pantallazo y operar con una mano sin sentirse abrumado.

---

## Fase 1 — Priorización de contenido y primer pantallazo (Hecha — 2026-12-27)

**Alcance:** `client/src/views/admin/MetricsPanelContent.tsx`, `client/src/views/admin/AppointmentsPanel.tsx`, `client/src/views/admin/DatePickerDialog.tsx`, `client/src/views/admin/AdminPanel.tsx`, `client/src/App.tsx`, `client/src/styles.css`

- **Navegación adaptativa:** sidebar lateral fija anclada al borde izquierdo en escritorio (`lg+`) y barra inferior fija de 4 apartados en móvil (`Resumen`, `Agenda`, `Clientes`, `Más` con panel desplegable para `Staff`, `Gastos` y `Horarios`). Estado activo en azul sólido (`bg-brand-blue text-brand-white`).
- **Cabecera minimalista sin saltos de layout (`Resumen`):** eliminado el botón `Actualizar`, la etiqueta `En curso`, la fecha duplicada y simplificado el título a `Resumen`. Enlace `Ir a hoy` movido arriba a la derecha con espacio reservado (`invisible pointer-events-none`) para no desplazar las flechas `‹`/`›`.
- **Rejilla inteligente de KPIs en móvil:** `Utilidad neta` a ancho completo arriba; `Ingresos brutos` y `Gastos del local` lado a lado (`grid-cols-2`); `Ticket promedio` debajo a ancho completo. Padding reducido en móvil (`p-3.5 sm:p-5`).
- **`Atención hoy` compacto en móvil:** vista previa de 2 clientes en riesgo en `< sm` (5 en `sm+`) con enlace `Ver más` siempre visible.
- **Agenda unificada con `Booking`:** tira semanal de tarjetas `56×72 px` reutilizando `booking.ts`, mes único activo (`DICIEMBRE` o `ENERO`, nunca combinado), cabecera fija `flex-nowrap` + `min-h-[320px]` + `scrollbar-gutter: stable` (cero saltos al cambiar a meses vacíos) y modal visual de calendario (`DatePickerDialog.tsx`) al pulsar `Otra fecha`.
- **Sin botón `Actualizar` global:** retirado de `Resumen`, `Agenda` admin, `BarberAgenda` y `MyAppointments`.

---

## Fase 2 — Divulgación progresiva (Hecha y aprobada — 2026-12-30)

- Componente local `CollapsibleCard` en `MetricsPanelContent.tsx` (100 % CSP-safe, sin desajustes de hidratación, cerrado por defecto en móvil `< sm` con resumen breve en 1 línea y siempre abierto en escritorio `sm+`):
  - `En qué se gasta`
  - `Nuevos vs. Recurrentes`
  - `Top clientes`
  - `Top servicios`
  - `Rendimiento por barbero`
  - `Desglose de citas`

---

## Fase 3 — Simplificación móvil de Agenda, Clientes y Gastos (Hecha y aprobada — 2026-12-30)

- **Agenda (`AppointmentsPanel.tsx`):** tarjetas simplificadas sin prefijos redundantes (`Cliente:`/`Barbero:`), hora directa cuando se filtra un día concreto y precio alineado a la derecha; barra de acciones en rejilla limpia de 2 columnas en móvil (`Completada` + `No-show`, `Cancelar` debajo y `Reasignar` en fila `select + botón`), targets `min-h-11 sm:min-h-9`.
- **Clientes (`ClientsPanel.tsx`):** oculta subtítulo técnico en móvil, convierte los 6 chips de segmento en una sola fila desplazable horizontalmente (`overflow-x-auto sm:flex-wrap`), quita el badge redundante `Activo` (solo resalta `Inactivo`), compacta teléfono/visitas/gasto y ordena `Ver ficha` + `Desactivar`/`Activar` en 2 columnas limpias en móvil.
- **Gastos (`ExpensesPanel.tsx`):** formulario `Registrar gasto` colapsable por defecto en móvil (`< sm`, siempre abierto en `sm+` o al editar), 9 chips de categoría en una sola fila horizontal desplazable en móvil, y tarjetas de gastos con monto alineado a la derecha y botones `Editar` + `Eliminar` en 2 columnas (`min-h-11 sm:min-h-9`).

---

## Fase 4 — Pulido táctil, animaciones sutiles y validación (Hecha — 2026-12-30)

- **Auditoría táctil `>= 44 px` en todo el panel admin:**
  - `StaffPanel.tsx`: encabezado *sentence case*, etiquetas en español (`Admin`/`Barbero`, badge `Inactivo` solo cuando aplica), botón `Desactivar`/`Activar` a `min-h-11 w-full sm:min-h-9 sm:w-auto`.
  - `ServicesPanel.tsx`, `CalendarPanel.tsx` y `BlocksPanel.tsx`: encabezados *sentence case*, bordes unificados `border-brand-control-border`, todos los inputs/selects/checkboxes y botones de formulario a `min-h-11` en móvil (`shape="xl"`), y acciones de tarjeta (`Editar` + `Eliminar`/`Desactivar`) en 2 columnas `grid-cols-2`.
  - `ClientsPanel.tsx`, `ExpensesPanel.tsx`, `MetricsPanelContent.tsx` y `AppointmentsPanel.tsx`: ajuste de los últimos controles menores (`Ver todos los segmentos`, `Ver todos los clientes`, `Ir a hoy` e inputs/botones del formulario de gastos) a `min-h-11` en móvil.
- **Validación integral:** `prettier`, `tsc --noEmit`, `eslint client server shared prisma`, `npm test` (`36/36`, `293/293`), `npm run build:client` e `impeccable detect --json` (`0` hallazgos) en todos los archivos del panel admin.
