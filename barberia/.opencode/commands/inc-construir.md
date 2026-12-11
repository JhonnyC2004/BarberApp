---
description: Paso 1 — Construir el incremento indicado con el agente Constructor.
agent: desarrollador
---
Lee `AGENTS.md`, `docs/BACKLOG.md` y `docs/PROGRESS.md`.
Toma el incremento $ARGUMENTS (o el primer `Pendiente` con dependencias `Hecho`), márcalo como `En curso` en `docs/BACKLOG.md`, anótalo en `docs/PROGRESS.md` e impleméntalo siguiendo estricto alcance y convenciones (sin adelantar el siguiente incremento).
No toques módulos ajenos ni agregues dependencias sin permiso. Al terminar, corre `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` (y `npm run test:int` si aplica) y dime qué quedó listo y qué archivos modificaste.
