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

## Fase 2 — Divulgación progresiva (Pendiente de aprobación)

- Agrupar las secciones secundarias de `Resumen` en bloques colapsables (`<details>` / acordeón accesible y CSP-safe) cerrados por defecto en móvil y abiertos en escritorio:
  - `En qué se gasta`
  - `Nuevos vs. Recurrentes`
  - `Top clientes` / `Top servicios`
  - `Rendimiento por barbero`
  - `Desglose de citas`

---

## Fase 3 — Simplificación móvil de Agenda, Clientes y Gastos (Pendiente de aprobación)

- Reducir texto secundario redundante en las tarjetas de citas y clientes en móvil.
- Compactar acciones en barras limpias y evitar apilar más de 2 botones grandes por fila.
- Revisar filtros secundarios en `Clientes` y `Gastos` para que no ocupen media pantalla antes del listado.

---

## Fase 4 — Pulido táctil, animaciones sutiles y validación (Pendiente de aprobación)

- Auditar que todos los controles móviles cumplan `>= 44 px` de área táctil.
- Verificar feedback visual claro (`active`, foco, `prefers-reduced-motion`).
- Correr suite completa, detector estático `impeccable detect` y verificación visual final.
