# ADR-0005: Serialización app-level para bloqueos y calendario

- **Estado:** Aceptado
- **Fecha:** 2026-12-10
- **Decisores:** Desarrollador responsable
- **Reemplaza a:** ninguno
- **Reemplazado por:** ninguno
- **Relacionados:** ADR-0001, ADR-0002

## Contexto

La restricción de exclusión `appointments_no_overlap` (ADR-0002) garantiza el
no-solapamiento **cita-vs-cita** en PostgreSQL. Sin embargo, `BarberBlock` y
`CalendarException` viven en tablas distintas: un bloqueo o un cambio de horario
puede pisar citas `CONFIRMED` sin que la restricción de exclusión lo detecte.
Validar solo con un `SELECT` previo e `INSERT`/`UPDATE` posterior permite una
carrera entre un bloqueo/cierre y una reserva o reasignación concurrente.

## Decisión

Las validaciones **bloqueo-vs-cita** y **feriado/cierre-vs-cita** se ejecutan
dentro de una transacción que toma un **advisory lock transaccional** de
PostgreSQL (`pg_advisory_xact_lock`), serializando la operación con reservas y
reasignaciones:

| Operación | Clave de lock |
|---|---|
| Bloqueo de barbero | `barber:<barberId>` |
| Feriado / excepción de calendario | `date:<YYYY-MM-DD>` |

Las claves se derivan con `hashtextextended(<clave>, 0)` (64 bits) y se
centralizan en `server/shared/locks.ts`. Si el rango pisa citas `CONFIRMED`, la
API responde **409** con la lista de citas en `error.details`; no se borra ni
modifica nada en silencio.

### Orden canónico y formato de claves

Cuando una operación necesita más de un lock (p. ej. reserva o reasignación que
además revalida el calendario), el orden es **siempre**:

1. `barber:<barberId>` (lock del barbero).
2. `date:<YYYY-MM-DD>` (lock de la fecha de negocio).

Nunca se toma primero el lock de fecha y después el de barbero. Este orden único
evita *deadlocks* entre reservas, bloqueos, cambios de calendario y
reasignaciones. El formato de la clave de fecha es literal
`date:` + fecha de negocio `YYYY-MM-DD` (en `America/Guayaquil`), sin hora ni
zona; el formato de la clave de barbero es `barber:` + `id` del usuario. Ambas
se construyen solo con `barberLockKey`/`dateLockKey` de `server/shared/locks.ts`
para no divergir.

INC-09 (reservas) e INC-10 (reasignación) deben reutilizar estos locks:
reserva y reasignación toman el lock del barbero y, al revalidar calendario, el
lock de la fecha (respetando el orden anterior). La exclusión `btree_gist`
sigue siendo la verdad cita-vs-cita.

## Alternativas consideradas

- **Restricción de exclusión entre tablas:** PostgreSQL no permite una
  `EXCLUDE` que compare filas de tablas distintas sin triggers o una tabla
  unificada; mayor complejidad para un negocio pequeño.
- **Aislamiento `SERIALIZABLE` + reintentos:** correcto pero añade lógica de
  reintento y mayor carga cognitiva que un lock explícito.
- **Solo validación en aplicación sin lock:** rechazada; mantiene la carrera
  check-then-insert.

## Consecuencias

**Positivas**
- Serializa cambios de calendario/bloqueos con reservas sin tocar la exclusión.
- Convención única y reutilizable para INC-09/INC-10.
- Errores 409 con detalle de las citas afectadas.

**Negativas / costos**
- Obliga a recordar tomar el lock en cada operación que valide contra citas.
- Riesgo residual si un endpoint futuro omite el lock; mitigado con revisión y
  tests de integración.

**Riesgos y mitigaciones**
- Colisión de claves → se usa `hashtextextended` de 64 bits.
- Drift entre incrementos → helpers compartidos y esta ADR como referencia.

## Seguimiento

- [x] Aplicar locks en INC-06 (bloqueos y excepciones de calendario).
- [ ] Reutilizar `lockBarber`/`lockDate` en INC-09 (reserva) e INC-10
  (reasignación).
- [ ] Test de concurrencia bloqueo-vs-reserva cuando exista el endpoint de
  reservas (INC-09).
