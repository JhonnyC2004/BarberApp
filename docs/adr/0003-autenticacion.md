# ADR-0003: Autenticación sin email

- **Estado:** Aceptado
- **Fecha:** 2026-12-09
- **Decisores:** Desarrollador responsable
- **Reemplaza a:** ninguno
- **Reemplazado por:** ninguno
- **Relacionados:** ADR-0001, ADR-0004

## Contexto

Se requiere autenticación y autorización por roles (`ADMIN`, `BARBER`, `CLIENT`)
para un sistema pequeño, con un único mantenedor y presupuesto limitado. Se
decidió **eliminar el email** del sistema (sin verificación ni reset por correo)
para evitar un proveedor transaccional y su costo/complejidad, coherente con la
decisión de no incluir recordatorios (D6). Desde una revisión crítica se concluyó
que escribir autenticación a mano es el código más sensible de mantener para una
sola persona.

## Decisión

Usar **Better Auth** (open source, gratuito) self-hosted, con adaptador de
**Prisma**, contra el mismo PostgreSQL de la aplicación.

- Identificador de login: **usuario** (o **teléfono**) **+ contraseña**. Sin email.
- El registro crea siempre `role = CLIENT` fijado en el **servidor**.
- Sesiones con cookie `httpOnly`, `Secure` en producción, `SameSite` y chequeo de
  `Origin` (CSRF). Expiración/rotación de sesión.
- **Reset de contraseña asistido por admin**: se expone como **endpoint** en el
  MVP; su interfaz queda post-MVP. El cambio de contraseña por el propio usuario
  exige la contraseña actual.
- **Fallback** si el flujo sin email de la librería no es viable: autenticación
  propia mínima con `crypto.scrypt` de Node + sesiones persistidas en la BD.
- Implementación (INC-03): Better Auth 1.7.30 con `username` y `admin` plugins.
  Login por usuario o teléfono; el teléfono se resuelve a usuario antes de
  autenticar. Reset de admin con `setUserPassword` + `revokeUserSessions`.

> **Checkpoint INC-03 (2026-12-09): resuelto.** Better Auth 1.7.30 es
> **ESM-only** y su integración con Express no funciona en CJS; se migró el
> server a ESM (`"type": "module"`, NodeNext). Su registro exige email, así que
> se usa un **email sintético interno** `${username}@barberia.local`, nunca
> expuesto ni usado para comunicaciones. El fallback `crypto.scrypt` no se
> activó.

> **Actualización INC-15 (2026-12-15): superficie HTTP de Better Auth.** El
> handler nativo publica endpoints que se saltan el borde de la app (Zod,
> limitador de login, rechazo de `INACTIVE`), p. ej. `sign-up/email`,
> `sign-in/*`, `update-user`, `change-password` e `is-username-available`. Se
> adopta una **lista blanca**: por HTTP solo se exponen
> `POST /api/auth/sign-out` y `GET /api/auth/get-session`; el resto de
> `/api/auth/*` responde **403**. Registro, login, perfil y reset pasan por los
> endpoints propios (`/api/register`, `/api/login`, `/api/me`,
> `/api/admin/users/*`), que invocan `auth.api.*` internamente. El cambio de
> contraseña por el propio usuario **no** se expone en el MVP (no tiene UI); si
> se necesita, se añadirá como endpoint propio con Zod y contraseña actual.

> **Actualización Fase 2 (2026-12-19): Magic Link de un solo uso por WhatsApp (Q3 / Opción A).**
> Para evitar fricción en móvil al entrar desde el bot de WhatsApp sin romper la
> política sin email ni `A8`, se aprueba un flujo de **Magic Link de un solo
> uso** entregado en el fragmento de URL `#t=<token>` (nunca en query string,
> evitando que quede en logs del proxy o cabeceras `Referer`). El token opaco se
> almacena únicamente como hash SHA-256 en `MagicLoginToken` con TTL corto
> (15–30 min). Se canjea mediante `POST /api/auth/magic-link` (Zod `.strict()`,
> rate limit por IP, consumo atómico): verifica `User.status = ACTIVE` y emite
> una sesión estándar de Better Auth (`HttpOnly`/`SameSite=Lax`); si el `phone`
> verificado por WhatsApp corresponde a un cliente nuevo, solicita únicamente
> `fullName` (1 paso) y crea la cuenta con `role = CLIENT` fijado en servidor.
> Este mecanismo mantiene intactos la política sin email, `A8` (`clientId`
> siempre de sesión), `User.status` como fuente de verdad y la lista blanca de
> `/api/auth/*`. Ver [`ADR-0006`](0006-mensajeria-whatsapp-recordatorios.md).

## Alternativas consideradas

- **Clerk / Supabase Auth / Auth0:** buena experiencia, pero giran en torno a
  email/teléfono con OTP (SMS = costo), separan el *store* de usuarios del
  Postgres de la app y añaden dependencia/costo. Rechazadas por no-email y
  portabilidad.
- **Auth.js (NextAuth):** orientado a Next.js; menos natural en Express + SPA.
- **Auth hecha a mano:** control total, pero máxima superficie de error de
  seguridad y deuda de mantenimiento. Se mantiene solo como *fallback*.
- **Argon2id nativo:** más fuerte, pero dependencia nativa con fricción en
  Docker/Windows. El fallback usa `crypto.scrypt` (sin dependencias).

## Consecuencias

**Positivas**
- Menos código de seguridad propio (hash, sesiones, CSRF, rate limit).
- Sin proveedor externo ni costo; todo en el mismo PostgreSQL.
- Sin email: menos dependencias y menos PII.

**Negativas / costos**
- Dependencia de la madurez de Better Auth en el escenario sin email.
- El reset no es autoservicio: depende del admin.
- La librería introduce su propio esquema de tablas (user/session/account).
- Better Auth 1.7.x exige ESM: el server no puede volver a CJS sin cambiar de
  librería.
- El email sintético es un detalle interno; no debe filtrarse en respuestas ni
  logs.

**Riesgos y mitigaciones**
- Inmadurez del flujo sin email → checkpoint en INC-03 + fallback definido.
- Escalada de privilegios en registro → rol fijado en servidor + test de
  mass-assignment.
- Enumeración de usuarios → mensajes de error genéricos + rate limiting.

## Seguimiento

- [x] Integrar Better Auth y validar login sin email (INC-03).
- [x] Implementar endpoint de reset asistido por admin (INC-03/INC-14).
- [x] Restringir la superficie HTTP de Better Auth a una lista blanca (INC-15).
- [ ] Implementar canje de Magic Link por WhatsApp en `#t=...` (INC-21/INC-23).
- [ ] Si se activa el fallback, crear ADR de reemplazo.
