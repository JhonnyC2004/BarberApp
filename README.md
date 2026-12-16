# BarberApp

Sistema web de reservas para barberías pequeñas. Permite a los clientes reservar y gestionar sus citas, a los barberos administrar su agenda y al administrador configurar los servicios y la operación del negocio.

> **Estado:** proyecto en desarrollo. El flujo principal de cliente, la agenda del barbero, el panel administrativo y el endurecimiento de seguridad (INC-15) están completados. Queda pendiente INC-16 (despliegue, backups y documentación) antes de pasar a producción.

## Funcionalidades

- Registro e inicio de sesión con usuario o teléfono y contraseña.
- Roles de cliente, barbero y administrador.
- Catálogo de servicios con duración y precio.
- Consulta de disponibilidad por barbero, servicio y fecha.
- Reserva con protección ante conflictos simultáneos e idempotencia.
- Consulta y cancelación de citas según las reglas del negocio.
- Agenda del barbero, cierre de citas como atendidas o inasistencia, y gestión de bloqueos.
- Panel de administración para servicios, calendario, personal y citas.
- Horarios, feriados y excepciones configurables.

## Tecnologías

- TypeScript, Node.js y Express
- React y Vite
- PostgreSQL y Prisma
- Better Auth
- Docker Compose, Caddy y Vitest

## Requisitos

- Node.js 20 o superior y npm
- Docker Desktop con Docker Compose

## Inicio rápido (Windows PowerShell)

Desde la raíz del repositorio:

```powershell
Set-Location .\barberia
npm install
Copy-Item .env.example .env
```

Edita `.env` y reemplaza `BETTER_AUTH_SECRET` por un secreto aleatorio de al menos 32 caracteres. Para desarrollo local, el archivo de ejemplo configura PostgreSQL en `localhost:5432`.

Inicia la base de datos, aplica las migraciones, carga datos de desarrollo y ejecuta la aplicación:

```powershell
docker compose up -d db
npm run db:deploy
npm run db:seed
npm run dev
```

La aplicación web estará disponible en `http://localhost:5173` y la API en `http://localhost:3000`. El endpoint de salud es `http://localhost:3000/health`.

También puedes iniciar todo el stack con Docker Compose:

```powershell
docker compose up --build
```

En ese modo (con `NODE_ENV=development` por defecto), Caddy expone la API y `/health` en `http://localhost:8080`; para la interfaz web en desarrollo usa `npm run dev` en `http://localhost:5173`. El servido estático de la SPA en producción (`NODE_ENV=production`) se completa en INC-16. No uses las credenciales ni los secretos de desarrollo en un entorno real.

## Comandos útiles

Ejecuta estos comandos desde `barberia/`:

| Comando | Descripción |
| --- | --- |
| `npm run dev` | API y cliente en modo desarrollo |
| `npm run build` | Compila el servidor y el cliente |
| `npm start` | Ejecuta el servidor compilado |
| `npm run typecheck` | Verifica los tipos de TypeScript |
| `npm run lint` | Ejecuta ESLint |
| `npm test` | Ejecuta las pruebas unitarias |
| `npm run test:int` | Ejecuta pruebas de integración; requiere PostgreSQL |
| `npm run db:deploy` | Aplica migraciones pendientes |
| `npm run db:seed` | Carga datos base de desarrollo |

## Estructura

El proyecto de la aplicación está en [`barberia/`](./barberia/):

```text
barberia/
├── client/      # SPA React
├── server/      # API Express organizada por dominios
├── shared/      # Contratos compartidos entre cliente y servidor
├── prisma/      # Esquema, migraciones y seed
└── docs/        # Backlog, decisiones y documentación del proyecto
```

Consulta [`barberia/docs/BACKLOG.md`](./barberia/docs/BACKLOG.md) para el alcance y avance, [`barberia/docs/SECURITY.md`](./barberia/docs/SECURITY.md) para las consideraciones de seguridad y [`barberia/docs/adr/`](./barberia/docs/adr/) para las decisiones de arquitectura.

## Alcance

El producto está orientado a una barbería pequeña y prioriza simplicidad, seguridad y mantenibilidad. Funcionalidades como pagos, notificaciones por correo, citas recurrentes y reservas walk-in no forman parte del alcance actual.
