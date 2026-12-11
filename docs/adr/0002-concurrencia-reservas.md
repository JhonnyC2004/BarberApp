# ADR-0002: Concurrencia en reservas de citas

- **Estado:** Aceptado
- **Fecha:** 2026-12-09
- **Decisores:** Desarrollador responsable
- **Reemplaza a:** ninguno
- **Reemplazado por:** ninguno
- **Relacionados:** ADR-0001, ADR-0005

## Contexto

El requisito fundamental es **no permitir doble reserva** del mismo barbero en el
mismo intervalo. Un chequeo en la aplicación (leer citas y luego insertar) sufre
una condición de carrera *check-then-insert*: dos solicitudes simultáneas pueden
pasar ambas la validación e insertar. A ~30 citas/día la contención es baja, pero
la corrección no debe depender del volumen ni de que el código "se acuerde" de
validar.

Además: cada cita ocupa `[starts_at, ends_at + buffer)`. Las citas canceladas no
deben bloquear el horario.

## Decisión

Garantizar el no-solapamiento **en la base de datos** con una **restricción de
exclusión** de PostgreSQL, usando la extensión `btree_gist`, sobre el rango
bloqueado por barbero:

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Appointment"
  ADD CONSTRAINT appointments_no_overlap
  EXCLUDE USING gist (
    barber_id WITH =,
    tstzrange(starts_at, blocked_until, '[)') WITH &&
  )
  WHERE (status <> 'CANCELLED');
```

- `blocked_until` = `ends_at + buffer` (se calcula al insertar, con snapshot).
- Rango semiabierto `[)` permite citas contiguas en el límite.
- La cláusula parcial excluye las canceladas para que liberen el cupo.
- La app hace un pre-chequeo para UX; si la BD rechaza (código PostgreSQL
  `23P01`), la API responde **409 Conflict** con mensaje claro.
- La creación de cita se envuelve en una **transacción** y acepta una clave de
  **idempotencia** para reintentos/doble clic.

## Alternativas consideradas

- **Lock de asesoría por (barbero, fecha)** dentro de transacción + verificación:
  sin extensión y compatible con Prisma, pero fácil de implementar mal y exige
  recordar el lock en cada ruta.
- **Isolation `SERIALIZABLE` + reintento:** sin extensión, pero añade lógica de
  reintentos y mayor carga cognitiva.
- **Validación solo en aplicación:** rechazada; no protege bajo concurrencia.

## Consecuencias

**Positivas**
- Corrección por construcción: ningún endpoint futuro puede "saltarse" la regla.
- Cancelar libera el cupo automáticamente (cláusula parcial).

**Negativas / costos**
- Requiere migración SQL cruda (Prisma no genera exclusion constraints).
- Dependencia de la extensión `btree_gist`.
- La restricción referencia el literal `'CANCELLED'`: cambiar el enum obliga a
  recrear la restricción.
- Riesgo de *drift* entre `schema.prisma` y el SQL; mitigado con tests.

**Riesgos y mitigaciones**
- Drift de migraciones → migración versionada + test de integración que verifica
  la restricción.
- Buffer mal aplicado → snapshot de `blocked_until` y tests con buffer.

## Seguimiento

- [x] Implementar la migración SQL cruda en INC-02 (`20261210023117_init`).
- [ ] Test de concurrencia (dos reservas paralelas con buffer → una sola persiste)
  en INC-09.
- [ ] Documentar el código de error `23P01` → `409` en el módulo `appointments`.
