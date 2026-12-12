# Reporte de Pruebas y Revisión — INC-09

> Handoff temporal entre el Tester/Auditor y el Constructor (ver `AGENTS.md` §10).
> El Tester/Auditor escribe este archivo; el Constructor lo lee y corrige.
> Al cerrar el incremento se limpia este archivo (vuelve a "sin revisión activa").

- **Incremento:** INC-09 — Reserva de cita (concurrencia + idempotencia)
- **Fecha:** 2026-12-11
- **Estado general:** APROBADO

## 1. Hallazgos Críticos (Bloquean cierre — corregir obligatorio)

_Sin hallazgos críticos._

## 2. Hallazgos Mayores / Mejoras Recomendadas

_Sin hallazgos mayores bloqueantes._

Notas menores no bloqueantes observadas durante la auditoría:

- `server/appointments/routes.ts:112` y `server/appointments/routes.ts:226`: `bookingFingerprintHash(input)` se calcula dos veces por solicitud (en el handler y dentro de `bookAppointment`). Sin impacto funcional; puede pasarse el hash ya calculado si se toca este archivo en el futuro.
- `server/auth/auth.int.test.ts:10` y `server/availability/availability.int.test.ts:28` (fuera del diff de INC-09): `USERNAME_PREFIX = "ita_"` usa `startsWith` (`LIKE 'ita_%'` en PostgreSQL, donde `_` actúa como comodín de un carácter), lo que en ejecución paralela colisionó con `"itap_"` en `appointments.int.test.ts` y potencialmente puede coincidir con `"itav_"`. Asimismo, `nextPhone()` compartía el mismo patrón `+5939...` en paralelo. Se aisló `server/appointments/appointments.int.test.ts` con `PREFIX = "itbk_"` y `+59371...`; queda recomendado normalizar los prefijos de `auth.int.test.ts` / `availability.int.test.ts` en una limpieza futura.
- Rate limit de escritura para `POST /api/appointments`: explícitamente diferido a `INC-15` según `docs/BACKLOG.md`.

## 3. Cobertura de Pruebas Añadida / Faltante

### Pruebas añadidas por Tester/Auditor

- `server/appointments/idempotency.test.ts` (unitarias, 8/8 en verde):
  - Equivalencia de `bookingFingerprintHash` ante distintos formatos de offset (`Z`, `-05:00`, `+00:00`).
  - `trim` de `barberId`/`serviceId` y rechazo de vacíos, tipos inválidos, falta de campos y fechas calendario imposibles (`2027-02-30`).
  - Rechazo de `Idempotency-Key` vacía (`""`), solo espacios o no-string.
- `server/appointments/appointments.int.test.ts` (integración/seguridad contra PostgreSQL real, 17/17 en verde):
  - `403 FORBIDDEN` también para rol `ADMIN` (además de `BARBER`), rechazo CSRF por `Origin` cruzado (`403`) y rechazo `401` para sesión de cliente pasado a `INACTIVE`.
  - Contrato exacto de `AppointmentDto` (sin `idempotencyKey`, `idempotencyHash` ni PII) e inmutabilidad de snapshots (`durationMin`, `priceCents`) tras modificar/desactivar el servicio en el replay.
  - `404` para `barberId` inexistente o de rol no-`BARBER` (`CLIENT`) y `serviceId` inexistente, sin consumir la `Idempotency-Key`.
  - Borde de buffer (siguiente slot válido `09:45` tras `09:00` de 30 min + 5 min), reutilización de franja de cita `CANCELLED`, feriado cerrado (`409`), apertura especial (`07:00` → `201`, `13:00` → `409`) y bordes de ventana de reserva (+31 días y pasado → `409`).
  - Aislamiento de `Idempotency-Key` por cliente (`(clientId, idempotencyKey)`), equivalencia de offsets en replay (`-05:00` vs `Z`), rechazo `400` para `Idempotency-Key` vacía/espacios/`>128`, y colisión concurrente de misma clave con distinto payload en distinta fecha (`P2002` → `409 IDEMPOTENCY_CONFLICT`).

### Verificación ejecutada

- `npm run typecheck`: OK.
- `npm run lint`: OK.
- `npm run format:check`: OK.
- `npm test`: **13 archivos, 93/93 tests unitarios** en verde.
- `npm run test:int` (PostgreSQL real): **8 archivos, 81/81 tests de integración** en verde.

### Cobertura faltante / diferida

- La rama defensiva `23P01` (`isExclusionViolation` en `server/appointments/routes.ts:86-100`) queda cubierta a nivel de BD en `server/db/appointment-constraint.int.test.ts`; no se fuerza por HTTP porque `lockBarber` + `lockDate` serializan antes la escritura.

## 4. Veredicto para el Constructor

- **Veredicto:** **APROBADO** para cierre de **INC-09** (`/inc-cerrar INC-09`).
- **Auditoría técnica y de seguridad:**
  - Validación Zod `.strict()` en el borde (`clientId` rechazado en body, `startsAt` ISO 8601 con offset obligatorio, `Idempotency-Key` 1–128 tras `trim`).
  - Autorización `requireRole("CLIENT")` + `clientId` tomado exclusivamente de `res.locals.user.id` (sin mass-assignment ni IDOR).
  - Transacción única con orden canónico de locks (`lockBarber` → `lockDate`, ADR-0005), lectura transaccional por interfaces públicas (`users`, `services`, `calendar`, `blocks`, `appointments`) sin lecturas directas de tablas ajenas y sin PII en logs ni DTO.
- **Acción requerida para cerrar:** ejecutar el paso `/inc-cerrar INC-09` (actualizar `docs/BACKLOG.md` a `Hecho`, añadir entrada de cierre en `docs/PROGRESS.md` y limpiar este archivo a la plantilla sin revisión activa).
