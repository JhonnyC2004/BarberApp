# ADR-0006: Mensajería WhatsApp, enlace directo y recordatorios

- **Estado:** Aceptado
- **Fecha:** 2026-12-19
- **Decisores:** Desarrollador responsable
- **Reemplaza a:** ninguno
- **Reemplazado por:** ninguno
- **Relacionados:** ADR-0001, ADR-0002, ADR-0003, ADR-0004, ADR-0005

## Contexto

Con el MVP cerrado (INC-01 a INC-16), se planifica la **Fase 2 (Post-MVP)** para
permitir que los clientes escriban por WhatsApp desde su celular, reciban un
enlace directo al wizard móvil de 4 pasos de reserva y obtengan una confirmación
inmediata al reservar más un recordatorio automático antes de la cita.

El sistema atiende ~30 clientes/día (~900 citas/mes) con un único mantenedor,
sin Redis ni colas externas, y debe mantener simplicidad, bajo costo operativo,
consentimiento explícito del cliente y cero PII/secretos en logs.

## Decisión

Integrar **WhatsApp Cloud API oficial de Meta** mediante un módulo desacoplado
`server/messaging/` (sin dependencias npm nuevas, usando `fetch` nativo de Node
22 y `node:crypto`), respaldado por PostgreSQL y un worker ligero en proceso:

- **Proveedores (`MessagingProvider`):**
  - `MockMessagingProvider` en desarrollo local y pruebas automatizadas (sin red
    ni credenciales de Meta).
  - `WhatsAppCloudProvider` en producción (`WHATSAPP_PROVIDER=cloud`), con
    credenciales validadas únicamente cuando este modo está activo.
- **Webhook seguro e idempotente (`GET/POST /api/webhooks/whatsapp`):**
  - Verificación inicial con `hub.verify_token`.
  - Montado antes de `express.json()` usando `express.raw` para validar
    obligatoriamente la firma HMAC-SHA256 (`X-Hub-Signature-256`) con
    `crypto.timingSafeEqual`.
  - Deduplicación de entregas *at-least-once* mediante `WebhookEvent`
    (`provider_message_id` / `wamid` como clave primaria).
  - Rate limit por remitente para evitar amplificación de mensajes salientes.
- **Enlace directo con Magic Link en `#t=...` (Q3 / Opción A):**
  - El bot responde con `https://<dominio>/reservar#t=<token>` hacia el wizard
    móvil de 4 pasos. El fragmento `#` evita exponer el token en logs de Caddy
    o cabeceras `Referer`. Detalle de autenticación en
    [`ADR-0003`](0003-autenticacion.md).
- **Opt-in y modelo de notificaciones (`AppointmentNotification`):**
  - `User` incorpora `whatsapp_opt_in` (default `false`) y
    `whatsapp_opt_in_at`.
  - `AppointmentNotification` registra `appointmentId`, `type`
    (`BOOKING_CONFIRMATION | REMINDER_BEFORE_APPOINTMENT`), `channel`
    (`WHATSAPP`), `status` (`PENDING | SENT | FAILED | SKIPPED`),
    `scheduledFor`, `sentAt`, `attempts`, `providerMessageId` y
    `lastErrorCode`.
  - **`@@unique([appointmentId, type])`** garantiza en BD que nunca se envíe
    dos veces la misma notificación, e índice `(status, scheduled_for)`.
- **Política de envíos (Q4):**
  - **Confirmación inmediata** al crear la cita y **1 recordatorio 4 h antes**
    (`REMINDER_LEAD_HOURS=4`, configurable), siempre que el cliente tenga
    `phone` y `whatsappOptIn = true`.
  - Las notificaciones se encolan en la misma transacción de creación de cita
    (bajo los locks canónicos `barber:` → `date:` de `ADR-0005`). Al cancelar,
    las pendientes pasan a `SKIPPED`.
  - Los mensajes son **informativos**: las citas siguen naciendo `CONFIRMED`,
    sin añadir un sub-estado `PENDING` de re-confirmación.
- **Worker en proceso:**
  - Poller en `server/index.ts` (controlado por `REMINDERS_ENABLED`, apagado
    limpio en `SIGTERM`).
  - Reserva lotes con `SELECT ... FOR UPDATE SKIP LOCKED`, revalida que la cita
    siga `CONFIRMED` y el usuario siga `ACTIVE` con `whatsappOptIn = true` (si
    no, marca `SKIPPED`), y aplica hasta `MAX_ATTEMPTS = 3` reintentos ante
    fallos transitorios.
- **Privacidad:** cero números de teléfono, tokens ni texto de mensajes en logs.

## Alternativas consideradas

- **Twilio / BSP intermediarios (360dialog, etc.):** sandbox rápido, pero añaden
  recargo por mensaje o cuota mensual (~US$20–50/mes) y otro tercero. Descartada
  por costo y simplicidad.
- **Librerías no oficiales (Baileys, whatsapp-web.js, Evolution):** costo cero,
  pero violan los TdS de WhatsApp, conllevan alto riesgo de baneo del número y
  exigen reconexiones manuales con QR. Descartada.
- **Redis + BullMQ / cola externa:** sobreingeniería para ~900 citas/mes en un
  VPS pequeño con un único mantenedor. PostgreSQL (`SKIP LOCKED` + restricción
  única) cubre la necesidad sin infraestructura extra.

## Consecuencias

**Positivas**
- Canal oficial y estable sin riesgo de bloqueo del número.
- Cero dependencias npm nuevas ni servicios de infraestructura adicionales.
- Garantía en BD contra duplicados y desacoplamiento total: un fallo de Meta
  nunca impide crear ni cancelar citas.
- Desarrollo y pruebas completas en local gracias a `MockMessagingProvider`.

**Negativas / costos**
- Costo mensual variable estimado de plantillas `utility` de WhatsApp fuera de
  la ventana de 24 h (~US$5–15/mes a ~900 citas/mes, según tarifa por país).
- Requiere dominio público HTTPS (VPS/Caddy de `ADR-0004`), cuenta Meta
  Business y aprobación previa de plantillas.
- Actualiza el alcance del MVP en `AGENTS.md`/`docs/BACKLOG.md` al incorporar
  recordatorios por WhatsApp y worker de notificaciones en Fase 2.

**Riesgos y mitigaciones**
- Entrega duplicada de webhooks → `WebhookEvent` por `wamid` + rate limit.
- Envío tras cancelación o baja de cuenta → revalidación de `CONFIRMED` +
  `ACTIVE` + `whatsappOptIn` justo antes de enviar y `SKIPPED` al cancelar.
- Fuga de token en enlaces → fragmento `#t=...`, hash SHA-256 en BD, TTL corto
  (15–30 min) y consumo atómico de un solo uso.
- Bloqueo por spam → consentimiento explícito (`whatsapp_opt_in`) y plantillas
  transaccionales aprobadas.

## Seguimiento

- [ ] Implementar migración Prisma, `MagicLoginToken` y `server/messaging/` (INC-21).
- [ ] Implementar webhook firmado y respuesta con Magic Link `#t=...` (INC-22).
- [ ] Implementar `POST /api/auth/magic-link` y `PATCH /api/me/preferences` (INC-23).
- [ ] Encolar confirmación + recordatorio 4 h antes y añadir worker en `server/index.ts` (INC-24).
- [ ] Actualizar `docs/adr/0004-hosting.md` con costos/variables de WhatsApp al activar producción.
