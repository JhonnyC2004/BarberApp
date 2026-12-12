# Reporte de Pruebas y Revisión — INC-08

> Handoff temporal entre el Tester/Auditor y el Constructor (ver `AGENTS.md` §10).
> El Tester/Auditor escribe este archivo; el Constructor lo lee y corrige.
> Al cerrar el incremento se limpia este archivo (vuelve a "sin revisión activa").

- **Incremento:** INC-08 — Endpoint de disponibilidad y listado de barberos
- **Fecha:** 2026-12-11
- **Estado general:** APROBADO (sin `C-*`; 2 `M-*` no bloqueantes)

## 1. Hallazgos Críticos (Bloquean cierre — corregir obligatorio)

_Sin hallazgos._ No se encontraron defectos funcionales, de seguridad ni de
contrato que bloqueen el cierre del incremento.

Puntos verificados sin hallazgo:

- **Validación en el borde:** `availabilityQuerySchema` exige
  `barberId`/`serviceId` (no vacíos, ≤100) y `date` como fecha de negocio real;
  parámetros repetidos (arrays) o fechas imposibles (`2026-02-30`) → 400
  `VALIDATION_ERROR` con detalle por campo. Desconocidos se descartan.
- **Anti-IDOR:** citas y bloqueos se consultan siempre filtrando por
  `barberId` (`server/availability/routes.ts:50-51`), cubierto por integración
  cruzada entre dos barberos.
- **Autorización/enumeración:** barbero inexistente, `CLIENT` o `INACTIVE` →
  mismo 404; servicio inactivo/inexistente → 404. `GET /api/barbers` solo
  expone `{ id, name }` de `BARBER` activos (`server/users/queries.ts:11-24`).
- **Rate limit:** ambos endpoints públicos pasan por `rateLimitMiddleware`
  (429 + `Retry-After`, formato de error uniforme).
- **Mass-assignment / datos sensibles:** endpoints de solo lectura; no hay PII
  ni internos en respuestas ni logs.
- **Intervalos semiabiertos y TZ:** el rango del día se calcula en
  `America/Guayaquil` y se convierte a `timestamptz`
  (`server/calendar/calendar.ts:150-155`); las consultas usan
  `startsAt < rangeEnd` / `blockedUntil > rangeStart` (correcto para
  `[starts, end)`). Cita `CANCELLED` no ocupa.
- **Índices:** `Appointment` y `BarberBlock` ya tienen `@@index([barberId,
  startsAt])`; la consulta del endpoint está soportada.

## 2. Hallazgos Mayores / Mejoras Recomendadas

### M-01 — El rate limit de lectura es un bucket compartido entre endpoints

- **Ubicación:** `server/app.ts:46` (instancia única) aplicada en
  `server/app.ts:49` (`/api/barbers`) y `server/app.ts:50`
  (`/api/availability`).
- **Impacto:** el presupuesto de 60 req/min por IP es **conjunto** para ambos
  endpoints: una pantalla que consulte barberos y disponibilidad consume 2 por
  vista, y varios clientes detrás de una misma IP/NAT comparten el bucket. No
  es un fallo (protege la BD en conjunto), pero la semántica no está
  documentada y puede sorprender en operación.
- **Acción sugerida:** documentar que el límite es compartido por IP en
  `docs/BACKLOG.md`/`.env.example`, o instanciar un limiter por endpoint si se
  desea un presupuesto independiente. No bloqueante.

### M-02 — Cast de `res.locals.query` en la ruta de disponibilidad

- **Ubicación:** `server/availability/routes.ts:32`
  (`res.locals.query as AvailabilityQuery`).
- **Impacto:** el cast anula el chequeo de tipos entre el esquema Zod y el
  consumidor; si el esquema cambia y la ruta no, TypeScript no lo detecta. El
  riesgo real es bajo porque `validateQuery` valida justo antes.
- **Acción sugerida:** tipar `validateQuery` de forma genérica
  (`<S extends z.ZodType>`) y anotar `res.locals` con el tipo inferido
  (`Response<unknown, { query: z.infer<S> }>`) para eliminar el cast. No
  bloqueante.

## 3. Cobertura de Pruebas Añadida / Faltante

### Pruebas añadidas (solo archivos de test)

| Archivo | Nivel | Casos |
|---|---|---|
| `server/availability/schemas.test.ts` (nuevo) | `U` | query válida + trim + descarte de desconocidos; campos obligatorios; fechas no reales (`2026-02-30`, `2026-13-01`, `2026-1-1`, ISO con hora…); bisiesto válido; ids vacíos/largos/no-string; `date` repetida como array |
| `server/shared/validation.test.ts` (nuevo) | `U` | `validateQuery` guarda la query parseada en `res.locals.query` y continúa; query inválida → `ApiError` 400 `VALIDATION_ERROR` con detalles por campo y sin tocar `res.locals` |
| `server/shared/rate-limit.test.ts` (ampliado) | `U` | `ipRateLimitKey` prioriza `req.ip` → `socket.remoteAddress` → `"desconocido"`; middleware deja pasar con cupo; 429 `RATE_LIMITED` + `Retry-After` al agotarlo |
| `server/availability/availability.int.test.ts` (ampliado) | `I`/`C`/`S` | `/api/barbers` excluye `INACTIVE` y `CLIENT`; query repetida → 400; cita `CANCELLED` no ocupa; fecha pasada y fuera de horizonte → 200 `{slots:[]}`; 429 también en `/api/availability`; config del negocio/ventana fijada en el test para no depender del `.env` local |

### Comandos ejecutados (todos en verde)

- `npm run typecheck` OK
- `npm run lint` OK
- `npm run format:check` OK
- `npm test` → **85/85** (12 archivos; línea base INC-08: 76, +9 nuevos)
- `npm run test:int` (PostgreSQL real, Docker Compose `db` healthy) →
  **64/64** (7 archivos; línea base: 61, +3 nuevos)

### Cobertura existente que se conserva

- 404 barbero inexistente/no barbero/inactivo; 404 servicio inexistente/inactivo.
- 400 por campos faltantes y fecha inválida.
- Día cerrado → 200 vacío; apertura especial (10:00–12:00) respetada.
- Ocupación por cita con buffer y anti-IDOR cruzado entre dos barberos.
- Bloqueos aplicados solo al barbero dueño.

### Faltante / opcional (no bloqueante)

- No se asserta el orden por nombre de `/api/barbers` (depende de la colación
  de la BD; bajo valor).
- No hay caso explícito `ADMIN` excluido de `/api/barbers` (el filtro por rol
  `BARBER` y el caso `CLIENT` ya cubierto lo hacen equivalente; registrarlo
  obligaría a otra alta sujeta al rate limit de sign-up de Better Auth).

## 4. Veredicto para el Constructor

**APROBADO** para cierre. No hay `C-*` que corregir. Los `M-01` y `M-02` son
mejoras no bloqueantes: pueden aceptarse explícitamente por el humano o
corregirse antes del cierre (M-01 documental/config, M-02 de tipado). Las
verificaciones de la DoD del incremento están cubiertas: criterios de
aceptación del backlog probados, suite unitaria e integración en verde,
typecheck/lint/formato limpios, sin cambios en código de producción por parte
del Tester/Auditor.

Al cerrar: actualizar el estado de INC-08 a `Hecho` en `docs/BACKLOG.md`,
anotar el cierre en `docs/PROGRESS.md` y limpiar este archivo a la plantilla
"sin revisión activa".