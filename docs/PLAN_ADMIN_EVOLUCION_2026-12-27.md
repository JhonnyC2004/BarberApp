# Plan de evolución — Panel de administración y fidelización de clientes

- **Fecha:** 2026-12-27
- **Ámbito:** Rol `ADMIN` (`Resumen`, `Clientes`, `Gastos`, `Agenda`)
- **Objetivo:** Convertir el panel en una herramienta diaria de decisión comercial y retención para el dueño/barbero de un local pequeño (3 barberos, ~30 clientes/día), sin sobreingeniería y respetando las reglas de [`AGENTS.md`](../AGENTS.md).
- **Estado:** Propuesta detallada para priorizar en próximos sprints (no altera `docs/BACKLOG.md` hasta aprobación).

---

## 1. Guardarraíles que se mantienen

- **Privacidad y seguridad:** el teléfono del cliente solo se expone a `requireRole("ADMIN")` y nunca se registra en logs; enlaces `wa.me` con dígitos sanitizados.
- **Un solo paquete y cero dependencias nuevas innecesarias:** aprovechar PostgreSQL + Prisma + React + SVG declarativo CSP-safe (`style-src 'self'`, sin `style=` inline).
- **Sin automatismos fuera de alcance:** las campañas por WhatsApp en este plan son manuales y asistidas (abren `wa.me` con texto editable prellenado); el envío automático queda reservado al Hito M9.
- **Compatibilidad SSR:** todos los componentes nuevos deben seguir renderizando en Vitest con `renderToString`.

---

## 2. Resumen de fases propuestas

| Fase | Foco | Tamaño | Valor para el dueño |
|---|---|---|---|
| **Fase A** | Fidelización accionable y perfil de consumo para promociones | M | Saber **a quién** escribir, **qué promo** ofrecer y **en 1 toque** por WhatsApp |
| **Fase B** | Caja diaria y calculadora de comisiones | M | Cerrar el día en 10 segundos y evitar errores al calcular nómina |
| **Fase C** | Mapa de horas pico y huecos muertos | M | Identificar días/horas flojas para lanzar descuentos sin regalar margen |
| **Fase D** | Rentabilidad por minuto de silla y costo de fugas | S | Priorizar los servicios que dejan más `$/hora` y medir pérdidas por `no-show` |

---

## 3. Fase A — Fidelización accionable de clientes (Hecha y aprobada — 2026-12-30)

### 3.1 Qué se calcula por cliente (backend `server/admin/` + `server/metrics/`)

Partiendo de los datos ya existentes (`Appointment`, `AppointmentService`, `Service`, `User`), ampliar el resumen/detalle del cliente con:

1. **Cadencia personal de retorno:**
   - Promedio de días entre citas `COMPLETED` del cliente (`avgDaysBetweenVisits: number | null`).
   - Días transcurridos desde la última visita (`daysSinceLastVisit: number | null`).
   - Indicador relativo `isOverdueByCadence: boolean` (cuando `daysSinceLastVisit > avgDaysBetweenVisits * 1.3`, mínimo 2 visitas previas; si solo tiene 1–2 visitas, usar fallback de 30 días).
   - *Por qué importa:* un cliente que viene cada 12 días a arreglarse la barba ya se está yendo al día 18, aunque la regla fija de 30 días aún no lo marque.
2. **Perfil de consumo:**
   - `favoriteServiceName` (y frecuencia, p. ej. `"Corte + barba (80%)"`) leyendo `appointment_services` con fallback a `service`.
   - `preferredBarberId` / `preferredBarberName` (barbero con más visitas `COMPLETED`).
   - `preferredSlotLabel` (día/franja habitual, p. ej. `"Sábados por la mañana"`).
   - `avgTicketCents` (gasto promedio por visita completada) y `lifetimeValueCents` (`totalSpentCents`).
   - `reliability`: conteo y tasa de cancelaciones y `no-show` personales.
3. **Segmentos accionables para promociones:**
   - **`VIP`**: clientes frecuentes de alto gasto acumulado (p. ej. ≥ 10 visitas o top 20% LTV) → promo de fidelidad/cortesía.
   - **`AT_RISK` (Por perder)**: superó su cadencia personal (o > 30 días sin cita próxima) → promo de reactivación.
   - **`SINGLE_SERVICE` (Oportunidad de combo)**: sus últimas 3+ visitas fueron de un solo servicio → promo para sumar barba o perfilado de cejas.
   - **`ONE_VISIT` (Segunda visita)**: solo 1 visita completada en los últimos 45 días → mensaje de bienvenida/descuento en la 2.ª cita.
   - **`INACTIVE`**: cuenta desactivada (excluida de campañas).

### 3.2 Experiencia en UI (`ClientsPanel.tsx` + ficha `<dialog>`)

- **En cada fila de cliente:**
  - Etiqueta de segmento + cadencia breve (`"Vuelve cada 18 d · hace 26 d"`).
  - Servicio y barbero favorito en una línea compacta (`"Corte clásico · Barbero Uno"`).
  - Botón **`WhatsApp`** con texto prellenado según segmento (editable antes de enviar en WhatsApp).
- **En la ficha `<dialog>` del cliente:**
  - Resumen de consumo (LTV, ticket promedio, cadencia, horario favorito, barbero habitual, confiabilidad).
  - **Plantillas de mensaje listas** según segmento (solo 1 clic para abrir `wa.me`):
    - *Reactivación:* `"Hola {nombre}, hace {dias} días que no te vemos en {barberia}. ¿Te reservamos tu {servicioFavorito} esta semana?"`
    - *Combo / upsell:* `"Hola {nombre}, en tu próxima visita por {servicioFavorito} puedes sumar arreglo de barba con un beneficio especial."`
    - *Segunda visita:* `"Hola {nombre}, gracias por visitarnos. ¿Agendamos tu próximo corte con {barbero}?"`
    - *VIP:* `"Hola {nombre}, gracias por ser cliente frecuente de {barberia}. Queremos premiar tu próxima visita."`
- **Mini-registro opcional de contacto (siguiente iteración dentro de Fase A):**
  - Campos mínimos en tabla ligera o en `User`: `lastPromoSentAt` y `lastPromoNote` (p. ej. `"Reactivación ene"`).
  - Objetivo: evitar escribirle dos veces seguidas al mismo cliente en la misma semana.

---

## 4. Fase B — Caja diaria y comisiones reales de barberos (Hecha y aprobada — 2026-12-30)

### 4.1 Resumen «Cierre de hoy»

- En `Resumen` (visible cuando el periodo activo incluye hoy):
  - Cobrado hoy (`COMPLETED`).
  - Pendiente de cierre (`CONFIRMED` vencidas) con salto directo a `Agenda`.
  - Falta por atender hoy (`CONFIRMED` futuras).
  - Inasistencias (`NO_SHOW`) de hoy.

### 4.2 Calculadora de comisiones

- Campo opcional `commissionPercent` (entero `0–100`) configurable por barbero desde `StaffPanel`.
- En `Resumen` / `Gastos`:
  - Tabla corta por barbero: `Generado` × `% comisión` = `Comisión estimada`.
  - Botón **«Registrar en nómina»** que abre el formulario de `ExpensesPanel` prellenado con `category: "PAYROLL"`, `amountCents` exacto y descripción `"Comisión {barbero} · {mes}"` (el admin siempre confirma antes de guardar).

---

## 5. Fase C — Mapa de horas pico y huecos muertos (Hecha y aprobada — 2026-12-31)

- Matriz compacta **Día × Franja horaria** (Lun–Sáb, bloques de 1 h entre `BUSINESS_OPEN_TIME` y `BUSINESS_CLOSE_TIME`) en SVG/grid CSS declarativo.
- Escala de intensidad usando solo la paleta de marca (`brand-surface` → `brand-blue/20` → `brand-blue/50` → `brand-blue`).
- **Uso comercial directo:** permite detectar franjas vacías repetitivas (p. ej. martes 10:00–12:00) para crear promociones en horarios de baja demanda en lugar de aplicar descuentos los viernes/sábados cuando ya se llena la agenda.
- Requiere incluir un agregado por `(dayOfWeek, hour)` en el endpoint de métricas o en un sub-endpoint dedicado `GET /api/admin/metrics/heatmap`.

---

## 6. Fase D — Rentabilidad por minuto de silla y costo de fugas

- **Ingreso por hora de silla en `Top servicios`:**
  - Calcular `(revenueCents / totalDurationMinutes) * 60` para comparar qué servicios rinden más por unidad de tiempo (útil para decidir qué empujar en combos).
- **Impacto económico de inasistencias y cancelaciones:**
  - Además de `% cancelación` y `% no-show`, mostrar los montos estimados no cobrados (`cancelledRevenueCents`, `noShowRevenueCents`), usando el snapshot `price_cents` ya guardado en cada cita.

---

## 7. Criterios de calidad y orden de implementación

1. **Primero datos y contratos (`shared/contracts.ts` + `server/`):** funciones puras con tests unitarios (`Vitest`) para cadencia, perfil de consumo, comisiones, mapa de calor y costo de fugas.
2. **Privacidad verificada:** tests de seguridad confirmando que solo `ADMIN` accede a teléfonos, métricas de clientes y comisiones.
3. **Pruebas SSR y móviles (`360px`):** cero `style=` inline, cero `orange`/`amber`, áreas táctiles `≥ 44px` en móvil y jerarquía visual serena sin sobrecargar `Resumen`.
4. **Orden sugerido en sprints:**
   - **Sprint 1:** Fase A núcleo (cadencia + servicio/barbero favorito + horario preferido + filtros y botón `WhatsApp` con plantilla).
   - **Sprint 2:** Fase B (comisiones + botón «Registrar en nómina») + Fase D (ingreso por hora de silla + dinero perdido por `no-show`).
   - **Sprint 3:** Fase C (mapa de horas pico/huecos muertos) + registro `lastPromoSentAt` / `lastPromoNote`.
