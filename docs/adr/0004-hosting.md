# ADR-0004: Hosting y operación

- **Estado:** Aceptado
- **Fecha:** 2026-12-09
- **Decisores:** Desarrollador responsable
- **Reemplaza a:** ninguno
- **Reemplazado por:** ninguno
- **Relacionados:** ADR-0001, ADR-0003

## Contexto

Presupuesto limitado y un único mantenedor. La aplicación es un monolito con
PostgreSQL y Docker Compose. Necesita estar siempre disponible para clientes
(~30/día) y permitir backups y recuperación razonables. No se requiere alta
disponibilidad ni escalado horizontal.

## Decisión

Desplegar en un **VPS pequeño** (orden de magnitud ~US$4–6/mes; a verificar al
contratar) con **Docker Compose**:

- Contenedores: `api` (sirve API + estáticos del SPA), `db` (PostgreSQL con
  volumen persistente) y `caddy` (TLS automático / reverse proxy).
- Migraciones aplicadas en el arranque (`prisma migrate deploy`).
- **Backup nocturno** con `pg_dump` a almacenamiento de objetos (p. ej.
  Backblaze B2 / Cloudflare R2, ~US$1/mes), con **restauración probada**.
- Monitorización mínima (uptime) y logs estructurados.

### Costo operativo estimado (aproximado, no verificado)

| Concepto | Estimación |
|----------|-----------|
| VPS | US$4–6/mes |
| Backups (objetos) | ~US$1/mes |
| Dominio | ~US$12/año |
| TLS | US$0 (Let's Encrypt/Caddy) |
| **Total** | **~US$5–8/mes** |

## Alternativas consideradas

- **Oracle Cloud Always Free:** US$0, pero con fricción de cuenta/arquitectura
  ARM y riesgo de reclamo de recursos.
- **PaaS gratuitos (Render/Fly/Railway):** cero operación, pero los free tiers
  duermen o limitan; mala experiencia para uso diario. Los planes pagos suben el
  costo mensual.
- **Postgres gestionado + PaaS:** menor operación, mayor costo (~US$15–30/mes).

## Consecuencias

**Positivas**
- Barato y siempre encendido; despliegue reproducible y portable.
- Control total del entorno.

**Negativas / costos**
- El mantenedor asume parcheo del SO, Node y dependencias, TLS, backups y
  monitoreo.
- Punto único de fallo: base de datos en el mismo host (aceptable a esta escala).

**Riesgos y mitigaciones**
- Pérdida de datos → backups nocturnos + **drill de restauración** documentado.
- Fallo del host → runbook de reconstrucción desde repo + backup.
- Secretos → `.env` fuera de Git, permisos restringidos, rotación.

## Seguimiento

- [ ] Elegir proveedor de VPS y de almacenamiento de backups al llegar a INC-16.
- [ ] Implementar y **probar** restauración antes de exponer al público.
- [ ] Documentar runbook de operación en el repo.
