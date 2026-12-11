# Reporte de Pruebas y Revisión — INC-07: Motor de disponibilidad (dominio puro)

> Handoff temporal entre el Tester/Auditor y el Constructor (ver `AGENTS.md` §10).
> El Tester/Auditor escribe este archivo; el Constructor lo lee y corrige.
> Al cerrar el incremento se limpia este archivo (vuelve a "sin revisión activa").

- **Incremento:** INC-07
- **Fecha:** 2026-12-11
- **Estado general:** APROBADO (sin hallazgos `C-*`; hay `M-*` a corregir o aceptar)

## Pruebas ejecutadas

| Comando | Resultado |
|---|---|
| `npm run typecheck` (`tsc --noEmit`) | En verde |
| `npm run lint` (`eslint .`) | En verde |
| `npm run format:check` (`prettier --check .`) | En verde |
| `npm test` | **73/73** unitarios (10 archivos) |
| `npm run test:int` | **52/52** contra PostgreSQL real (Docker disponible en esta sesión); sin regresiones |

Base previa al aporte de auditoría: 62/62. Se añadieron **11 pruebas** (8 en
`server/availability/availability.test.ts`, 2 en `server/calendar/calendar.test.ts`
y el ajuste del caso de estados).

## 1. Hallazgos Críticos (Bloquean cierre — corregir obligatorio)

_Sin hallazgos._

No hay endpoints, auth, BD, logs ni PII nuevos: el incremento es una función pura
más config y un helper de calendario. La superficie de ataque queda para INC-08.

## 2. Hallazgos Mayores / Mejoras Recomendadas

- **[M-01]** `server/availability/availability.ts:14` — `AvailabilityAppointmentStatus`
  duplica el enum `AppointmentStatus` de Prisma. Si se añade un estado nuevo, el
  compilador no lo señala y el filtro `status !== "CANCELLED"` lo tratará como
  ocupante en silencio.
  - **Acción sugerida:** derivar la unión de `AppointmentStatus` (import solo de
    tipo) o de una constante compartida; la pureza no exige duplicar el enum.

- **[M-02]** `server/availability/availability.ts:84-88` — no se valida que `date`
  sea una fecha de negocio real (`isBusinessDate` existe y no se usa):
  `businessDateToUtcDate("2026-02-30")` normaliza a `2026-03-02` y podría devolver
  slots de un día inexistente.
  - **Acción sugerida:** validar con Zod en el borde HTTP (INC-08) y documentar
    el contrato de entrada del motor; opcionalmente fallar rápido aquí.

- **[M-03]** `server/shared/config.ts:55` — con `z.coerce.number()`,
  `BOOKING_MIN_LEAD_MINUTES=""` coacciona a `0` (pasa `min(0)`) y desactiva la
  anticipación mínima en silencio en vez de usar el default `60`. Es el mismo
  patrón preexistente de otras variables, pero aquí desactiva una restricción
  operativa. (`BOOKING_HORIZON_DAYS=""` sí falla por `min(1)`.)
  - **Acción sugerida:** preprocesar `""` → `undefined` en el loader (helper
    compartido) para que aplique el default.

- **[M-04]** `server/availability/availability.ts:70` — el contrato puro no valida
  entradas degeneradas (`durationMin <= 0`, `bufferMinutes < 0`): con valores
  negativos puede producir slots con `endsAt < startsAt`. Hoy config y catálogo
  los validan aguas arriba, pero el motor no lo garantiza.
  - **Acción sugerida:** documentarlo en el JSDoc o añadir guardas baratas al
    inicio (`durationMin > 0`, `bufferMinutes >= 0`).

- **[M-05]** `docs/BACKLOG.md` (INC-08, seguimiento de seguridad) — el motor
  asume que `appointments` y `blocks` ya vienen filtrados por el barbero
  consultado (comentario en `availability.ts:48-51`). Si el endpoint olvida el
  filtro por `barberId` (anti-IDOR), la disponibilidad filtraría la ocupación de
  otros barberos.
  - **Acción sugerida:** cubrir en INC-08 con una prueba de integración que
    verifique el filtro por propietario, además de la validación Zod de
    `barber`/`date`/`service`.

- **[M-06]** (diferido, ya aceptado antes) `server/calendar/calendar.ts:46-52` —
  `businessDateInTimeZone` construye un `Intl.DateTimeFormat` por invocación. El
  motor lo llama una vez por consulta; se mantiene diferido hasta medir.
  - **Acción sugerida:** caché por zona si aparece como cuello de botella.

## 3. Cobertura de Pruebas Añadida / Faltante

Añadida (auditoría):

- [x] `blocked_until` cabe **exacto** en el cierre (último slot 16:45 con 15 min y buffer 0) y se pierde con buffer 1
- [x] Borde semiabierto por ambos extremos de una cita (`[10:00, 10:35)`: entra 09:30 y 10:45, no 10:30)
- [x] Solo `CANCELLED` libera el cupo (`CONFIRMED`/`COMPLETED`/`NO_SHOW` ocupan)
- [x] Bloqueo que cruza medianoche desde el día anterior
- [x] Bloqueo que empieza justo en el cierre (no afecta) y bloqueo que cubre todo el día (lista vacía)
- [x] Anticipación con precisión de instante (30 s descartan el slot de 10:00)
- [x] Anticipación 0: conserva el inicio actual y descarta los pasados
- [x] Horizonte anclado a la **fecha de negocio** de `now`, no a la fecha UTC (22:00 local)
- [x] `now` pasado el cierre o duración mayor que el día → lista vacía
- [x] `businessDateInTimeZone` en cruce de año y con zona desconocida (`RangeError`)

Faltante (fuera de alcance, para INC-08):

- [ ] Integración del endpoint: parámetros inválidos → 400, día cerrado → lista vacía, filtro por barbero (anti-IDOR)

## 4. Veredicto para el Constructor

- [x] Sin ítems `C-*` abiertos.
- [ ] Ítems `M-*` corregidos o aceptados explícitamente (M-01..M-04 corregibles en este incremento; M-05 va a INC-08; M-06 diferido).
- [ ] Actualizar el conteo de pruebas en `docs/PROGRESS.md` (73/73 unitarios) al cerrar.
- [ ] Limpiar este archivo al cerrar el incremento.

## 5. Correcciones del Constructor (2026-12-11)

- **[M-01] Corregido:** `AvailabilityAppointmentStatus` ahora se deriva del enum
  `AppointmentStatus` de Prisma mediante `import type`, sin duplicar la unión.
- **[M-02] Corregido:** `getAvailableSlots` valida `isBusinessDate(date)` y lanza
  `RangeError` ante fechas inexistentes/formato inválido; el contrato de entrada
  queda documentado en el JSDoc (el borde HTTP seguirá validando con Zod en
  INC-08).
- **[M-03] Corregido:** helper `emptyEnvToUndefined` en `config.ts`: `""` en
  `BOOKING_MIN_LEAD_MINUTES` / `BOOKING_HORIZON_DAYS` equivale a ausente y aplica
  los defaults `60` / `30`.
- **[M-04] Corregido:** guardas baratas al inicio del motor: `durationMin` finito
  y `> 0`, `bufferMinutes` finito y `>= 0`; en caso contrario, `RangeError`.
- **[M-05] Trasladado a INC-08:** anotado en `docs/BACKLOG.md` (filtro por
  `barberId` anti-IDOR + prueba de integración y validación Zod del endpoint).
- **[M-06] Sin cambios:** se mantiene diferido por decisión previa (caché de
  `Intl.DateTimeFormat` hasta medir).

Pruebas de regresión añadidas: fecha de negocio inválida, duraciones/buffers
degenerados y variables de entorno vacías.

Verificación tras corregir: `npm run typecheck`, `npm run lint`,
`npm run format:check` en verde; `npm test` **76/76** y `npm run test:int`
**52/52** contra PostgreSQL real.