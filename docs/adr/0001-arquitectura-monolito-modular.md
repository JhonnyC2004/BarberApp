# ADR-0001: Arquitectura — monolito modular

- **Estado:** Aceptado (documento versionado; borrador vivo)
- **Fecha:** 2026-12-09
- **Decisores:** Desarrollador responsable
- **Reemplaza a:** ninguno
- **Reemplazado por:** ninguno
- **Relacionados:** ADR-0002, ADR-0003, ADR-0004, ADR-0005

## Contexto

Sistema web de reservas para una barbería pequeña: 3 barberos, 1 administrador,
~30 clientes/día (~900/mes). Un único desarrollador mantenedor, presupuesto
limitado. Requisitos: autenticación y autorización por roles, gestión de clientes
y servicios, consulta de disponibilidad, reserva/cancelación de citas y panel
administrativo. Stack obligatorio: TypeScript, React, Node.js, PostgreSQL,
Prisma, Docker, Git. Prioridad: simplicidad, seguridad, mantenibilidad; evitar
sobreingeniería.

### Requisitos y decisiones confirmadas (conversación de diseño)

| ID | Decisión |
|----|----------|
| D1 | Los clientes **se registran** (rol `CLIENT`). |
| D2 | **El cliente reserva** por autoservicio. |
| D3 | Los barberos **inician sesión** y gestionan su propia agenda. |
| D4 | Cancelación libre del cliente hasta **4 h antes** (configurable); después solo `ADMIN`. |
| D5 | Horario base **08:00–17:00**; el admin gestiona feriados; servicios de **15–30 min**. |
| D6 | **Sin** recordatorios (email/WhatsApp/SMS) en el MVP. |
| D7 | Zona horaria `America/Guayaquil` (UTC-5), moneda USD, UI `es-EC`. |
| D10 | Sin citas recurrentes ni walk-ins en el MVP. |
| Buffer | **Global fijo** (5 min por defecto), aplicado al final de cada cita. |
| Email | **Sin email** en el sistema (login por usuario/teléfono). Ver ADR-0003. |

### Supuestos (a validar, no confirmados como hechos)

- Una sola sede y una sola zona horaria de negocio.
- Un barbero atiende una cita a la vez; no se modelan recursos compartidos.
- Cita = 1 cliente + 1 barbero + 1 servicio.
- Ecuador no aplica horario de verano actualmente (mitiga, no elimina, riesgos de DST).

## Decisión

Adoptar un **monolito modular**: una API REST en Node.js/TypeScript con módulos
de dominio de fronteras explícitas, un frontend **React (SPA)**, **PostgreSQL**
con **Prisma** como ORM, y **Docker Compose** para desarrollo y despliegue. Todo
en un **único paquete** con carpetas `server/`, `client/`, `shared/`.

La corrección de no-solapamiento se garantiza en la base de datos (ver
ADR-0002). La autenticación se resuelve con una librería (ADR-0003). El hosting
es un VPS pequeño (ADR-0004).

### Estructura implementada

```
barberia/
├── server/            # API REST + módulos de dominio (auth, users, services,
│   │                  # calendar, blocks, availability, appointments, admin)
│   ├── db/            # cliente Prisma y bootstrap de admin en producción
│   └── shared/        # config, validación, errores, rate limit, seguridad, locks, logging
├── client/            # SPA React
├── shared/            # tipos y contratos compartidos (`contracts.ts`)
├── prisma/            # schema + migraciones (incluye SQL de exclusión) + seed dev
├── scripts/           # backup y restore PostgreSQL (sh / ps1)
└── docs/              # ADR, backlog, bitácora, seguridad y runbook
```

> Nota: respecto al borrador inicial se eliminó el subnivel `server/modules/` y
> el módulo `clients/` (los clientes son `User` con `role = CLIENT`),
> manteniendo fronteras estrictas donde cada módulo accede en Prisma solo a su
> propia tabla.

### Módulos y responsabilidades

| Módulo | Responsabilidad |
|--------|-----------------|
| `auth` | Sesiones, login por usuario/teléfono, guards de rol. |
| `users` | Cuentas y perfiles (`full_name`, `phone`), estado (`ACTIVE`/`INACTIVE`). |
| `services` | Catálogo: duración (15–30), precio, activo. |
| `calendar` | Horario base + excepciones/feriados gestionados por admin. |
| `blocks` | Bloqueos puntuales (`BarberBlock`) por barbero con validación contra citas. |
| `availability` | Cálculo puro de slots (buffer, horario, citas, feriados). |
| `appointments` | Reserva/cancelación, máquina de estados, idempotencia. |
| `admin` | Composición: staff, servicios, calendario, agenda global, override. |
| `shared` | Config, Prisma, validación (Zod), errores, logging, tiempo. |

### Modelo de datos de alto nivel

- **User** — `id, username(unique), phone, role, full_name, status, created_at`
  (sin email; credenciales/sesiones las gestiona Better Auth).
- **Service** — `id, name, duration_min (CHECK 15–30), price_cents, active`.
- **CalendarException** — `date, closed | open/close, created_by`.
- **Appointment** — `id, client_id, barber_id, service_id, starts_at, ends_at,
  blocked_until (= ends_at + buffer), duration_min (snapshot), price_cents
  (snapshot), status, cancelled_at`.
- **BusinessHours** — no es tabla; horario base en configuración.

### Decisiones de proceso

- Pruebas unificadas en **Vitest**.
- Reset de contraseña **asistido por admin** expuesto como **endpoint** en el MVP
  (su UI queda post-MVP).
- **Un solo paquete** (sin workspaces) para reducir complejidad.
- Métricas básicas quedan **post-MVP**.

## Alternativas consideradas

- **Next.js full-stack (SSR + Server Actions):** menos cableado inicial, pero
  acopla la lógica de negocio al framework y dificulta aislar las reglas de
  dominio. Menor portabilidad.
- **SPA + BaaS/serverless (Supabase Auth/DB/RLS + Edge Functions):** arranque
  rápido, pero introduce lock-in, *store* separado y lógica dispersa en políticas
  RLS; además empuja a email/SMS.
- **Microservicios / event-driven / CQRS:** descartado por violar las
  restricciones (1 dev, ~30 citas/día, simplicidad).

## Consecuencias

**Positivas**
- Portabilidad total y bajo costo; despliegue reproducible con Docker.
- Lógica de dominio pura y testeable (buffer, disponibilidad, ventana de cancelación).
- Seguridad explícita y auditable (roles y ownership en servidor).
- Reutilización de la lógica ya probada en `practica-sdd` (motor de solapamiento).

**Negativas / costos**
- Hay que integrar y mantener la capa de auth y la API (aunque sea con librería).
- Dos superficies (API + SPA) y duplicación potencial de tipos; mitigado con
  `shared/`.
- Requiere disciplina para respetar fronteras de módulos y no sobre-capar.

**Riesgos y mitigaciones**
- Sobreingeniería → regla: dominio + acceso a datos, sin capas ceremoniales.
- Duplicación de tipos → carpeta `shared/`.
- Drift de migraciones SQL crudas → documentar y cubrir con tests (ADR-0002).

## Seguimiento

- [x] Validar supuestos (sede única, 1 servicio por cita, DST) al iniciar INC-01.
- [x] Definir comandos reales en INC-01 y actualizar `AGENTS.md`.
- [x] Mantener el backlog y los ADR sincronizados con cada incremento.
