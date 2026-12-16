# BarberApp

Sistema web de reservas para barberías pequeñas. Permite a los clientes reservar y gestionar sus citas, a los barberos administrar su agenda y al administrador configurar los servicios y la operación del negocio.

> **Estado:** MVP completo (INC-01 a INC-16 cerrados). Listo para probar en local con Docker Compose y para desplegar en un VPS siguiendo [`docs/RUNBOOK.md`](./docs/RUNBOOK.md).

## Funcionalidades

- Registro e inicio de sesión con usuario o teléfono y contraseña (sin email visible).
- Roles de cliente (`CLIENT`), barbero (`BARBER`) y administrador (`ADMIN`).
- Catálogo de servicios con duración (15–30 min) y precio en USD.
- Consulta de disponibilidad por barbero, servicio y fecha en `America/Guayaquil`.
- Reserva con no-solapamiento garantizado por PostgreSQL (`btree_gist`) e idempotencia.
- Cancelación según ventana configurable, cierre de citas (`COMPLETED`/`NO_SHOW`), reapertura y reasignación.
- Agenda del barbero y gestión de bloqueos.
- Panel de administración para staff, servicios, calendario/feriados, bloqueos y citas.

## Tecnologías

- TypeScript estricto, Node.js 22 y Express 5
- React 19 y Vite
- PostgreSQL 16 y Prisma 6
- Better Auth
- Docker Compose, Caddy y Vitest

## Requisitos

- Node.js 20 o superior y npm
- Docker Desktop (Windows/macOS) o Docker Engine con Docker Compose (Linux)

## Inicio rápido en local (Windows PowerShell)

```powershell
npm install
Copy-Item .env.example .env
```

Edita `.env` y reemplaza `BETTER_AUTH_SECRET` por un secreto aleatorio de al menos 32 caracteres.

### Opción A: probar el MVP completo con Docker Compose

```powershell
docker compose up --build -d
npm run db:seed
```

Esto levanta PostgreSQL, aplica las migraciones automáticamente (`migrate`), arranca la API con la SPA compilada y expone todo mediante Caddy en **`http://localhost:8080`** (salud en `http://localhost:8080/health`).

### Opción B: desarrollo con recarga en vivo

```powershell
docker compose up -d db
npm run db:deploy
npm run db:seed
npm run dev
```

La interfaz queda en `http://localhost:5173` y la API en `http://localhost:3000`.

> No uses `npm run db:seed` ni las credenciales de desarrollo en producción (`seed.ts` rechaza `NODE_ENV=production`). Para producción usa `npm run db:bootstrap-admin` (ver [`docs/RUNBOOK.md`](./docs/RUNBOOK.md)).

## Comandos útiles

| Comando | Descripción |
| --- | --- |
| `npm run dev` | API y cliente en modo desarrollo |
| `npm run build` | Compila el servidor y el cliente |
| `npm start` | Ejecuta el servidor compilado |
| `npm run typecheck` | Verifica los tipos de TypeScript |
| `npm run lint` | Ejecuta ESLint |
| `npm run format:check` | Verifica el formato con Prettier |
| `npm test` | Ejecuta las pruebas unitarias |
| `npm run test:int` | Ejecuta pruebas de integración (requiere PostgreSQL) |
| `npm run db:deploy` | Aplica migraciones pendientes |
| `npm run db:seed` | Carga datos base de desarrollo |
| `npm run db:bootstrap-admin` | Crea el admin inicial en producción si no existe |

## Estructura

```text
.
├── client/       # SPA React
├── server/       # API Express organizada por dominios
├── shared/       # Contratos compartidos entre cliente y servidor
├── prisma/       # Esquema, migraciones y seed de desarrollo
├── scripts/      # Scripts de backup y restore (bash y PowerShell)
└── docs/         # Backlog, progreso, seguridad, runbook y ADRs
```

## Documentación

- Operación, despliegue en VPS, backups y restauración: [`docs/RUNBOOK.md`](./docs/RUNBOOK.md)
- Seguridad y checklist auditado: [`docs/SECURITY.md`](./docs/SECURITY.md)
- Backlog incremental: [`docs/BACKLOG.md`](./docs/BACKLOG.md)
- Decisiones de arquitectura (ADR-0001 a ADR-0005): [`docs/adr/`](./docs/adr/)

## Alcance

El producto está orientado a una barbería pequeña y prioriza simplicidad, seguridad y mantenibilidad. Funcionalidades como pagos, notificaciones por correo/WhatsApp, citas recurrentes y reservas walk-in quedan fuera del MVP.
