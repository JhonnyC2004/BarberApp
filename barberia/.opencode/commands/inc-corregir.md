---
description: Paso 3 — Corregir los hallazgos C-*/M-* de docs/REVIEW_CURRENT.md con el Constructor.
agent: desarrollador
---
Lee `docs/REVIEW_CURRENT.md` (incremento $ARGUMENTS).
Corrige todos los hallazgos críticos `C-*` y mayores `M-*` reportados allí, sin salir del alcance del incremento, vuelve a ejecutar `npm run typecheck`, `npm run lint`, `npm run format:check` y toda la suite de tests (`npm test`, y `npm run test:int` si aplica), y dime el resultado. Deja constancia en `docs/REVIEW_CURRENT.md` de qué se corrigió por hallazgo.
