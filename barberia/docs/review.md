# Revisión QA/senior — INC-05 (catálogo de servicios)

- Fecha: 2026-12-10
- Alcance: `server/services/` (routes, schemas, tests), DTOs en
  `shared/contracts.ts`, montaje en `server/app.ts` y estado del backlog.
- Documento temporal de revisión; no forma parte del MVP.

## 1. Pruebas ejecutadas

| Prueba | Resultado |
|---|---|
| `npm test` (unitarios) | **Pasa** — 6 archivos, **27/27** tests |
| `npm run typecheck` | **Pasa** |
| `npm run lint` | **Pasa** |
| `npm run format:check` | **Pasa** |
| `npm run test:int` | **Pasa** — 4 archivos, **31/31** tests |

La integración corrió con el stack local de Docker Compose (`barberia-db-1`
healthy en `localhost:5432`, migraciones al día). Incluye los tests previos de
auth, exclusión y hardening, el test nuevo de auth para usuarios `INACTIVE` y
los 6 tests nuevos de servicios.

## 2. Cambios realizados en esta revisión

Ampliación de pruebas (sin cambios de comportamiento ni de código de producción):

- `server/services/schemas.test.ts` (+6 tests):
  - `name` con `trim`, y rechazo de vacío/solo espacios.
  - límite de 80 caracteres aceptado y 81 rechazado.
  - tipos incorrectos en `durationMin` (`"30"`, `15.5`, `NaN`), `priceCents`
    (`"500"`, `null`) y `active` (`"true"`).
  - límites de precio `0` y `MAX_PRICE_CENTS` aceptados; `-1` y `MAX+1`
    rechazados.
  - campos requeridos al crear (`name`, `durationMin`, `priceCents`).
  - `update` rechaza `null` y solo-claves-desconocidas.
- `server/services/services.int.test.ts` (+6 tests):
  - el DTO expuesto tiene exactamente `{id, name, durationMin, priceCents, active}`.
  - el nombre se persiste con `trim`.
  - límites de precio en HTTP (`0` y MAX → 201; MAX+1 → 400 con detalle).
  - `PATCH` inválido: duración 14, precio negativo, solo campo desconocido,
    `name: null` → 400.
  - mutaciones anónimas → 401 y rol `BARBER` → 403 (se añadió un agente barbero).
  - `DELETE` repetido → 204 idempotente y fila conservada con `active = false`.

## 3. Hallazgos por prioridad

### P1 — Bloqueaba el cierre de INC-05 (resuelto)

1. **`test:int` ejecutado y en verde (31/31)**: INC-05 puede sostenerse como
   `Hecho`. Cubre servicios, auth (incluido el caso `INACTIVE`), exclusión y
   hardening contra PostgreSQL real.

### P2 — Debería resolverse o documentarse

3. **`Service.name` no es único**: se permiten servicios duplicados por nombre.
   No está especificado; decidir si es intencional (p. ej. variantes) o añadir
   validación/índice.
4. **`PATCH` usa `findUnique` + `update`** (TOCTOU benigno porque no hay borrado
   físico). Se simplifica con un `update` que capture `P2025 → 404`.
5. **`MAX_PRICE_CENTS` solo se valida en la app**; la BD solo tiene
   `CHECK price_cents >= 0` (la duración sí tiene rango en BD). Aceptable, pero
   documentarlo o añadir el CHECK en una migración futura.
6. **Test de contrato del listado**: solo se verifica con `arrayContaining`; la
   forma exacta del DTO se cubrió en creación, no en el listado público.

### P3 — Observaciones menores

7. Sin paginación en listados (aceptable para el tamaño del catálogo).
8. `parseServiceId` no limita la longitud del id (sin impacto: Prisma
   parametriza).
9. El listado público devuelve `active: true` siempre (inofensivo).
10. El `cleanup` de integración borra servicios físicamente por prefijo; si
    alguna cita los referenciara fallaría por `onDelete: Restrict` (hoy no
    ocurre).

### Seguridad

Sin hallazgos de escalada de privilegios, inyección ni mass-assignment:
`requireRole("ADMIN")` cubre todo el router admin, Zod descarta campos
desconocidos, el DTO no expone campos internos y la baja es lógica (preserva
integridad referencial). El listado público solo muestra activos.

## 4. Qué queda pendiente (no bloquea el cierre)

1. Decidir el tema de nombres duplicados (P2-3) y documentarlo en INC-05/INC-06.
2. Opcional: simplificar el `PATCH` (P2-4) y añadir el contrato exacto del
   listado (P2-6).

## 5. Cómo reproducir

```powershell
# Estáticos y unitarios
npm run typecheck
npm run lint
npm run format:check
npm test

# Integración (requiere Docker Desktop o PostgreSQL en :5432)
docker compose up -d db
npm run test:int
```
